import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  UserMinus,
  Users,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { useAppShell } from '../../components/layout/AppShell';
import { compareMembersByRoleAndOrder, isMemberInActiveRoster } from '../../lib/clan-rules';
import { cn } from '../../lib/cn';
import { safeExternalUrl } from '../../lib/format';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { ClanRole, ClanSettings, FundEntry, Member, TtvRecord } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { CLAN_BRANCH_LABELS, hasPermission } from '../auth/permissions';
import { getLocalCalendarUtcMidnight } from '../funds/useFundData';
import { LeaveClanModal } from './LeaveClanModal';
import {
  CLAN_ROLES,
  getRoleBadgeVariant,
  getStatusTagBadgeVariant,
  MEMBER_STATUS_TAGS,
  MemberFormModal,
  parseIsoYearMonth,
  type MemberFormSubmitPayload,
} from './MemberFormModal';

type RosterTab = 'active' | 'left';
type RoleFilter = 'all' | ClanRole;
type TagFilter = 'all' | string;

const DEFAULT_MONTHLY_FEE = 50000;

function formatDateDisplay(isoDate: string | null): string {
  if (!isoDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function mapMemberMutationError(message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  if (message.includes('duplicate key') || message.includes('members_game_id_key')) {
    return 'ID Game này đã tồn tại trong danh sách thành viên.';
  }
  return message;
}

/**
 * Members Management page (`/members`).
 * Splits roster via `isMemberInActiveRoster` into active vs departed tabs and runs soft-leave flow.
 */
export function MembersPage() {
  const { profile } = useAuth();
  const { selectedBranch } = useAppShell();
  const { toast } = useToast();

  const canManageMembers = hasPermission(profile, 'can_manage_members');
  const canManageTtv = hasPermission(profile, 'can_manage_ttv');

  const currentYear = new Date().getFullYear();

  const [members, setMembers] = useState<Member[]>([]);
  const [monthlyEntries, setMonthlyEntries] = useState<FundEntry[]>([]);
  const [monthlyFundAmount, setMonthlyFundAmount] = useState(DEFAULT_MONTHLY_FEE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<RosterTab>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [tagFilter, setTagFilter] = useState<TagFilter>('all');

  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    member: Member | null;
  }>({ open: false, member: null });

  const [leavingMember, setLeavingMember] = useState<Member | null>(null);
  const [restoringMember, setRestoringMember] = useState<Member | null>(null);
  const [restoringSubmitting, setRestoringSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const [membersData, monthlyData, settingsRes] = await Promise.all([
        fetchAllPages<Member>((from, to) =>
          supabase
            .from('members')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('ingame_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<FundEntry>((from, to) =>
          supabase
            .from('fund_entries')
            .select('*')
            .eq('year', currentYear)
            .eq('entry_type', 'monthly')
            .order('id', { ascending: true })
            .range(from, to)
        ),
        supabase.from('clan_settings').select('monthly_fund_amount').eq('id', 1).maybeSingle(),
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      const fee = (settingsRes?.data as Pick<ClanSettings, 'monthly_fund_amount'> | null)
        ?.monthly_fund_amount;

      setMembers(membersData);
      setMonthlyEntries(monthlyData);
      setMonthlyFundAmount(
        typeof fee === 'number' && fee > 0 ? fee : DEFAULT_MONTHLY_FEE
      );
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách thành viên.');
      setLoading(false);
    }
  }, [currentYear]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadData]);

  const refDate = getLocalCalendarUtcMidnight();
  const memberById = new Map(members.map((item) => [item.id, item]));
  const branchMembers = members.filter(
    (m) => selectedBranch === 'all' || (m.branch ?? 'nhanh_1') === selectedBranch
  );

  const activeRosterMembers = branchMembers
    .filter((member) => isMemberInActiveRoster(member, refDate))
    .sort(compareMembersByRoleAndOrder);
  const leftRosterMembers = branchMembers
    .filter((member) => !isMemberInActiveRoster(member, refDate))
    .sort(compareMembersByRoleAndOrder);
  const pendingLeaveCount = activeRosterMembers.filter((member) => !member.is_active).length;

  const baseList = activeTab === 'active' ? activeRosterMembers : leftRosterMembers;
  const normalizedQuery = deferredSearch.trim().toLowerCase();

  const filteredMembers = baseList.filter((member) => {
    if (roleFilter !== 'all' && member.clan_role !== roleFilter) {
      return false;
    }
    if (tagFilter !== 'all' && !(member.status_tags ?? []).includes(tagFilter)) {
      return false;
    }
    if (normalizedQuery) {
      const haystacks = [
        member.ingame_name,
        member.game_id,
        member.facebook_name ?? '',
      ].map((s) => s.toLowerCase());
      if (!haystacks.some((h) => h.includes(normalizedQuery))) {
        return false;
      }
    }
    return true;
  });

  const incrementRecruiterTtv = async (
    recruiterId: string,
    joinedAt: string,
    recruiterName: string
  ) => {
    const { year, month } = parseIsoYearMonth(joinedAt);

    const existingRes = await supabase
      .from('ttv_records')
      .select('*')
      .eq('member_id', recruiterId)
      .eq('year', year)
      .eq('month', month)
      .maybeSingle();

    if (existingRes.error) {
      throw new Error(existingRes.error.message || 'Không thể đọc điểm TTV hiện tại.');
    }

    const existing = existingRes.data as TtvRecord | null;
    if (existing) {
      const { error: updateErr } = await supabase
        .from('ttv_records')
        .update({
          count: existing.count + 1,
          updated_by: profile?.id ?? null,
        })
        .eq('id', existing.id)
        .select()
        .single();
      if (updateErr) {
        throw new Error(updateErr.message || 'Không thể cộng điểm TTV.');
      }
    } else {
      const { error: insertErr } = await supabase
        .from('ttv_records')
        .insert({
          member_id: recruiterId,
          year,
          month,
          count: 1,
          updated_by: profile?.id ?? null,
        })
        .select()
        .single();
      if (insertErr) {
        throw new Error(insertErr.message || 'Không thể tạo bản ghi TTV.');
      }
    }

    toast({
      variant: 'success',
      title: `Đã cộng +1 TTV cho ${recruiterName}`,
      description: `Tháng T${month}/${year}`,
    });
  };

  const handleSaveMember = async (payload: MemberFormSubmitPayload) => {
    const editingTarget = formModalState.member;

    if (editingTarget) {
      const { data, error: updateError } = await supabase
        .from('members')
        .update({
          ingame_name: payload.ingameName,
          game_id: payload.gameId,
          facebook_name: payload.facebookName,
          facebook_url: payload.facebookUrl,
          clan_role: payload.clanRole,
          branch: payload.branch,
          joined_at: payload.joinedAt,
          recruited_by_member_id: payload.recruitedByMemberId,
          status_tags: payload.statusTags,
        })
        .eq('id', editingTarget.id)
        .select()
        .single();

      if (updateError) {
        throw new Error(
          mapMemberMutationError(updateError.message, 'Không thể cập nhật thành viên.')
        );
      }

      const updated = data as Member;
      setMembers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      toast({
        variant: 'success',
        title: 'Đã cập nhật thành viên',
        description: `${updated.ingame_name} (${updated.game_id})`,
      });
      return;
    }

    const { data, error: insertError } = await supabase
      .from('members')
      .insert({
        ingame_name: payload.ingameName,
        game_id: payload.gameId,
        facebook_name: payload.facebookName,
        facebook_url: payload.facebookUrl,
        clan_role: payload.clanRole,
        branch: payload.branch,
        joined_at: payload.joinedAt,
        recruited_by_member_id: payload.recruitedByMemberId,
        status_tags: payload.statusTags,
        is_active: true,
      })
      .select()
      .single();

    if (insertError) {
      throw new Error(
        mapMemberMutationError(insertError.message, 'Không thể thêm thành viên mới.')
      );
    }

    const created = data as Member;
    setMembers((prev) => [...prev, created]);
    toast({
      variant: 'success',
      title: 'Đã thêm thành viên mới',
      description: `${created.ingame_name} (${created.game_id})`,
    });

    if (payload.incrementRecruiterTtv && payload.recruitedByMemberId && canManageTtv) {
      const recruiterName =
        memberById.get(payload.recruitedByMemberId)?.ingame_name ?? 'người tuyển';
      try {
        await incrementRecruiterTtv(
          payload.recruitedByMemberId,
          payload.joinedAt,
          recruiterName
        );
      } catch (err) {
        toast({
          variant: 'warning',
          title: 'Đã lưu thành viên nhưng chưa cộng được +1 TTV',
          description: err instanceof Error ? err.message : undefined,
        });
      }
    }
  };

  const handleSoftLeaveSuccess = (updatedMember: Member) => {
    setMembers((prev) =>
      prev.map((item) => (item.id === updatedMember.id ? updatedMember : item))
    );

    const staysUntilMonthEnd = isMemberInActiveRoster(updatedMember, refDate);
    toast({
      variant: staysUntilMonthEnd ? 'warning' : 'info',
      title: staysUntilMonthEnd
        ? `${updatedMember.ingame_name}: Rời cuối tháng`
        : `${updatedMember.ingame_name} đã chuyển sang Đã rời clan`,
      description: staysUntilMonthEnd && updatedMember.active_until
        ? `Giữ hiển thị đến hết ${formatDateDisplay(updatedMember.active_until)}.`
        : 'Lịch sử thu quỹ vẫn được giữ nguyên.',
    });
  };

  const handleConfirmRestore = async () => {
    if (!restoringMember) return;
    setRestoringSubmitting(true);
    try {
      const { data, error: restoreError } = await supabase
        .from('members')
        .update({
          is_active: true,
          left_at: null,
          active_until: null,
        })
        .eq('id', restoringMember.id)
        .select()
        .single();

      if (restoreError) {
        throw new Error(restoreError.message || 'Không thể khôi phục thành viên.');
      }

      const updated = data as Member;
      setMembers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      toast({
        variant: 'success',
        title: 'Đã khôi phục thành viên',
        description: `${updated.ingame_name} đã trở lại danh sách hoạt động.`,
      });
      setRestoringMember(null);
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Không thể khôi phục thành viên',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setRestoringSubmitting(false);
    }
  };

  const isFiltered = Boolean(normalizedQuery || roleFilter !== 'all' || tagFilter !== 'all');

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Quản lý Thành viên
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Hồ sơ thành viên hoạt động, quy trình rời clan an toàn (xoá mềm) và ghi nhận người tuyển.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
            Làm mới
          </Button>
          {canManageMembers && (
            <Button
              size="sm"
              onClick={() => setFormModalState({ open: true, member: null })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Thêm thành viên
            </Button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Đang hoạt động
            </p>
            <p className="mt-1 text-2xl font-bold font-mono-data text-[var(--text-primary)]">
              {activeRosterMembers.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Rời cuối tháng (chờ lưu trữ)
            </p>
            <p className="mt-1 text-2xl font-bold font-mono-data text-[var(--status-warning)]">
              {pendingLeaveCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Đã rời clan
            </p>
            <p className="mt-1 text-2xl font-bold font-mono-data text-[var(--text-muted)]">
              {leftRosterMembers.length}
            </p>
          </CardContent>
        </Card>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-3 text-sm text-[var(--status-unpaid)]"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>
            Thử lại
          </Button>
        </div>
      )}

      {/* Tabs + Filters */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="tablist"
          aria-label="Phân loại thành viên"
          className="inline-flex w-fit rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'active'}
            onClick={() => setActiveTab('active')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer',
              activeTab === 'active'
                ? 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <span>Đang hoạt động</span>
            <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-mono-data">
              {activeRosterMembers.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'left'}
            onClick={() => setActiveTab('left')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer',
              activeTab === 'left'
                ? 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
          >
            <span>Đã rời clan</span>
            <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-mono-data">
              {leftRosterMembers.length}
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Tìm thành viên"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên ingame, ID, Facebook..."
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Lọc theo chức vụ"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            className="sm:w-48"
          >
            <option value="all">Tất cả chức vụ</option>
            {CLAN_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Lọc theo thẻ trạng thái"
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value)}
            className="sm:w-48"
          >
            <option value="all">Tất cả thẻ</option>
            {MEMBER_STATUS_TAGS.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Members Table */}
      <Card className="overflow-hidden">
        {loading && members.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-14 text-sm text-[var(--text-muted)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
            <span>Đang tải danh sách thành viên...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs text-[var(--text-muted)]">
                  <th scope="col" className="w-12 px-3 py-3 text-center font-semibold">
                    STT
                  </th>
                  <th scope="col" className="min-w-[170px] px-3 py-3 font-semibold">
                    Tên Ingame
                  </th>
                  <th scope="col" className="min-w-[110px] px-3 py-3 font-semibold">
                    ID Game
                  </th>
                  <th scope="col" className="min-w-[150px] px-3 py-3 font-semibold">
                    Facebook
                  </th>
                  <th scope="col" className="min-w-[140px] px-3 py-3 font-semibold">
                    Chức vụ
                  </th>
                  <th scope="col" className="min-w-[140px] px-3 py-3 font-semibold">
                    Người tuyển
                  </th>
                  <th scope="col" className="min-w-[110px] px-3 py-3 font-semibold">
                    Ngày gia nhập
                  </th>
                  {activeTab === 'left' && (
                    <th scope="col" className="min-w-[110px] px-3 py-3 font-semibold">
                      Ngày rời
                    </th>
                  )}
                  {canManageMembers && (
                    <th scope="col" className="min-w-[170px] px-3 py-3 text-right font-semibold">
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={
                        (activeTab === 'left' ? 8 : 7) + (canManageMembers ? 1 : 0)
                      }
                      className="px-4 py-12 text-center text-sm text-[var(--text-muted)]"
                    >
                      <div className="flex flex-col items-center gap-2">
                        <Users className="h-6 w-6 opacity-50" aria-hidden="true" />
                        <span>
                          {isFiltered
                            ? 'Không tìm thấy thành viên nào khớp bộ lọc.'
                            : activeTab === 'active'
                              ? 'Chưa có thành viên hoạt động.'
                              : 'Chưa có thành viên nào rời clan.'}
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member, index) => {
                    const leavingEndOfMonth =
                      !member.is_active && isMemberInActiveRoster(member, refDate);
                    const safeFbUrl = safeExternalUrl(member.facebook_url);
                    const recruiter = member.recruited_by_member_id
                      ? memberById.get(member.recruited_by_member_id)
                      : null;

                    return (
                      <tr
                        key={member.id}
                        className="transition-colors hover:bg-[var(--table-row-hover)]"
                      >
                        <td className="px-3 py-2.5 text-center font-mono-data text-[var(--text-muted)]">
                          {index + 1}
                        </td>

                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--text-primary)] whitespace-nowrap">
                              {member.ingame_name}
                            </span>
                            {(leavingEndOfMonth || (member.status_tags && member.status_tags.length > 0)) && (
                              <div className="flex flex-wrap items-center gap-1">
                                {leavingEndOfMonth && (
                                  <Badge
                                    variant="warning"
                                    className="w-fit text-[10px] px-1.5 py-0"
                                    title={
                                      member.active_until
                                        ? `Giữ hiển thị đến ${formatDateDisplay(member.active_until)}`
                                        : undefined
                                    }
                                  >
                                    Rời cuối tháng
                                  </Badge>
                                )}
                                {(member.status_tags ?? []).map((tag) => (
                                  <Badge
                                    key={tag}
                                    variant={getStatusTagBadgeVariant(tag)}
                                    className="w-fit text-[10px] px-1.5 py-0"
                                  >
                                    {tag}
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 font-mono-data text-[var(--text-muted)] whitespace-nowrap">
                          {member.game_id}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {safeFbUrl ? (
                            <a
                              href={safeFbUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[var(--brand-cobalt-strong)] hover:underline"
                            >
                              <span className="max-w-[140px] truncate">
                                {member.facebook_name || 'Facebook'}
                              </span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-[var(--text-muted)]">
                              {member.facebook_name || '—'}
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={getRoleBadgeVariant(member.clan_role)}>
                              {member.clan_role}
                            </Badge>
                            {member.branch && (
                              <Badge variant={member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}>
                                {CLAN_BRANCH_LABELS[member.branch]}
                              </Badge>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-2.5 text-[var(--text-muted)] whitespace-nowrap">
                          {recruiter ? recruiter.ingame_name : '—'}
                        </td>

                        <td className="px-3 py-2.5 font-mono-data text-[var(--text-muted)] whitespace-nowrap">
                          {formatDateDisplay(member.joined_at)}
                        </td>

                        {activeTab === 'left' && (
                          <td className="px-3 py-2.5 font-mono-data text-[var(--text-muted)] whitespace-nowrap">
                            {formatDateDisplay(member.left_at)}
                          </td>
                        )}

                        {canManageMembers && (
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`Sửa ${member.ingame_name}`}
                                onClick={() => setFormModalState({ open: true, member })}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Sửa</span>
                              </Button>

                              {member.is_active ? (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  aria-label={`Báo rời clan ${member.ingame_name}`}
                                  onClick={() => setLeavingMember(member)}
                                >
                                  <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Báo rời clan</span>
                                </Button>
                              ) : (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  aria-label={`Khôi phục ${member.ingame_name}`}
                                  onClick={() => setRestoringMember(member)}
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Khôi phục</span>
                                </Button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <MemberFormModal
        open={formModalState.open}
        onOpenChange={(open) => setFormModalState((prev) => ({ ...prev, open }))}
        member={formModalState.member}
        activeMembers={activeRosterMembers}
        allMembers={members}
        canManageTtv={canManageTtv}
        onSubmit={handleSaveMember}
      />

      <LeaveClanModal
        open={Boolean(leavingMember)}
        onOpenChange={(open) => {
          if (!open) setLeavingMember(null);
        }}
        member={leavingMember}
        monthlyEntries={monthlyEntries}
        loadedEntriesYear={currentYear}
        monthlyFundAmount={monthlyFundAmount}
        onSuccess={handleSoftLeaveSuccess}
      />

      <Dialog
        open={Boolean(restoringMember)}
        onOpenChange={(open) => {
          if (!open) setRestoringMember(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Khôi phục thành viên</DialogTitle>
            <DialogDescription>
              Đưa thành viên <strong>{restoringMember?.ingame_name}</strong> trở lại danh sách đang hoạt động.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => setRestoringMember(null)}
              disabled={restoringSubmitting}
            >
              Huỷ
            </Button>
            <Button loading={restoringSubmitting} onClick={() => void handleConfirmRestore()}>
              Xác nhận khôi phục
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
