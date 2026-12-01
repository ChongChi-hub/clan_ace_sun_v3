import { useDeferredValue, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardList,
  Copy,
  Download,
  Filter,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAppShell } from '../../components/layout/AppShell';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import {
  compareMembersByRoleAndOrder,
  computeFundSummary,
  isMemberBillableForMonth,
  isMemberInActiveRoster,
  isMemberVisibleInYearMatrix,
} from '../../lib/clan-rules';
import { exportElementToPng } from '../../lib/export-png';
import { formatVnd } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { ClanRole, EntryType, FundEntry, Member } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../auth/permissions';
import { DonationFineModal } from './DonationFineModal';
import { FundCellModal } from './FundCellModal';
import { FundKpiCards } from './FundKpiCards';
import { FundMatrixTable, type MemberMatrixRow } from './FundMatrixTable';
import { QuickReportModal } from './QuickReportModal';
import { getLocalCalendarUtcMidnight, useFundData } from './useFundData';

type StatusFilter = 'all' | 'active' | 'unpaid_current' | 'left';
type RoleFilter = 'all' | ClanRole;

const CLAN_ROLES: ClanRole[] = [
  'Leader',
  'Co-Leader',
  'QTV',
  'Thành viên chính thức',
  'Thành viên',
];

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentWeekBounds(now: Date): { start: string; end: string } {
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return { start: toLocalYmd(monday), end: toLocalYmd(sunday) };
}

/**
 * Main Fund Dashboard & Monthly Income Matrix page (`/`).
 * Combines 5 KPI summary cards, filterable sticky-column matrix, split-permission modals, and Quick Unpaid Report.
 */
export function FundDashboardPage() {
  const { selectedYear, selectedBranch } = useAppShell();
  const { profile } = useAuth();
  const { toast } = useToast();

  const {
    members,
    yearEntries,
    yearExpenses,
    settings,
    allTimeIncome,
    allTimeExpense,
    sharedYearIncome,
    loading,
    error,
    reload,
    insertMonthlyFundEntry,
    updateMonthlyFundEntry,
    deleteMonthlyFundEntry,
    insertDonationOrFine,
    updateDonationOrFine,
    deleteDonationOrFine,
  } = useFundData(selectedYear);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [onlyUnpaidMonth, setOnlyUnpaidMonth] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [hasCusThisWeek, setHasCusThisWeek] = useState<boolean | null>(null);
  const matrixRef = useRef<HTMLDivElement | null>(null);

  const [cellModalState, setCellModalState] = useState<{
    open: boolean;
    member: Member | null;
    month: number;
    entryId: string | null;
  }>({ open: false, member: null, month: 1, entryId: null });

  const [donationFineState, setDonationFineState] = useState<{
    open: boolean;
    member: Member | null;
    entryType: Extract<EntryType, 'donation' | 'fine'>;
  }>({ open: false, member: null, entryType: 'donation' });

  const [quickReportOpen, setQuickReportOpen] = useState(false);

  const canCreate = hasPermission(profile, 'can_create_fund');
  const canEditDelete = hasPermission(profile, 'can_edit_delete_fund');

  const now = new Date();
  const refDate = getLocalCalendarUtcMidnight();
  const defaultReportMonth = selectedYear === now.getFullYear() ? now.getMonth() + 1 : 1;
  const targetMonth = selectedMonth;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    async function loadBqtReminders() {
      if (profile?.role === 'leader') {
        try {
          const { count, data, error: pendingErr } = await supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pending');
          if (!cancelled && !pendingErr) {
            const nextCount =
              typeof count === 'number' ? count : Array.isArray(data) ? data.length : 0;
            setPendingCount(nextCount);
          }
        } catch {
          // Ignore reminder errors
        }
      } else if (!cancelled) {
        setPendingCount(0);
      }

      try {
        const { data: cusRows, error: cusErr } = await supabase
          .from('cus_events')
          .select('id, event_date')
          .order('event_date', { ascending: false })
          .range(0, 19);
        if (!cancelled) {
          if (cusErr || !Array.isArray(cusRows)) {
            setHasCusThisWeek(null);
          } else {
            const { start, end } = getCurrentWeekBounds(new Date());
            const found = cusRows.some((ev) => {
              const d = typeof ev.event_date === 'string' ? ev.event_date.slice(0, 10) : '';
              return d >= start && d <= end;
            });
            setHasCusThisWeek(found);
          }
        }
      } catch {
        if (!cancelled) {
          setHasCusThisWeek(null);
        }
      }
    }

    void loadBqtReminders();
    return () => {
      cancelled = true;
    };
  }, [profile?.role]);

  // Derive KPIs during render (1 ví quỹ chung across both branches)
  const rawKpis = computeFundSummary({
    members,
    yearEntries,
    yearExpenses,
    allTimeIncome,
    allTimeExpense,
    settings,
    refDate,
  });
  const kpis =
    sharedYearIncome !== null
      ? {
          ...rawKpis,
          yearIncome: sharedYearIncome,
          yearNet: sharedYearIncome - rawKpis.yearExpense,
        }
      : rawKpis;

  // Group year entries by member_id during render
  const entriesByMember = new Map<string, FundEntry[]>();
  for (const entry of yearEntries) {
    const list = entriesByMember.get(entry.member_id);
    if (list) {
      list.push(entry);
    } else {
      entriesByMember.set(entry.member_id, [entry]);
    }
  }

  const normalizedQuery = deferredSearch.trim().toLowerCase();

  // Derive visible and filtered matrix rows during render (ordered Leader -> Co-Leader -> QTV -> Thành viên)
  const allYearRows: MemberMatrixRow[] = members
    .filter(
      (member) =>
        (selectedBranch === 'all' || (member.branch ?? 'nhanh_1') === selectedBranch) &&
        isMemberVisibleInYearMatrix(member, selectedYear, yearEntries, refDate)
    )
    .sort(compareMembersByRoleAndOrder)
    .map((member) => {
      const memberEntries = entriesByMember.get(member.id) ?? [];
      const monthlyEntries = new Map<number, FundEntry>();
      const donationEntries: FundEntry[] = [];
      const fineEntries: FundEntry[] = [];
      let donationTotal = 0;
      let fineTotal = 0;
      let rowTotal = 0;

      for (const entry of memberEntries) {
        rowTotal += entry.amount;
        if (entry.entry_type === 'monthly' && entry.month !== null) {
          monthlyEntries.set(entry.month, entry);
        } else if (entry.entry_type === 'donation') {
          donationEntries.push(entry);
          donationTotal += entry.amount;
        } else if (entry.entry_type === 'fine') {
          fineEntries.push(entry);
          fineTotal += entry.amount;
        }
      }

      return {
        member,
        monthlyEntries,
        donationEntries,
        fineEntries,
        donationTotal,
        fineTotal,
        rowTotal,
      };
    });

  const unpaidActiveRows = allYearRows.filter(
    (row) =>
      isMemberInActiveRoster(row.member, refDate) &&
      isMemberBillableForMonth(row.member, selectedYear, targetMonth) &&
      (row.monthlyEntries.get(targetMonth)?.amount ?? 0) === 0
  );

  const filteredRows = allYearRows.filter((row) => {
    const { member } = row;
    if (normalizedQuery) {
      const matchesName = member.ingame_name.toLowerCase().includes(normalizedQuery);
      const matchesId = member.game_id.toLowerCase().includes(normalizedQuery);
      const matchesFb = (member.facebook_name ?? '').toLowerCase().includes(normalizedQuery);
      if (!matchesName && !matchesId && !matchesFb) {
        return false;
      }
    }

    if (roleFilter !== 'all' && member.clan_role !== roleFilter) {
      return false;
    }

    if (onlyUnpaidMonth) {
      const isUnpaidTarget =
        isMemberInActiveRoster(member, refDate) &&
        isMemberBillableForMonth(member, selectedYear, targetMonth) &&
        (row.monthlyEntries.get(targetMonth)?.amount ?? 0) === 0;
      if (!isUnpaidTarget) {
        return false;
      }
    }

    if (statusFilter === 'active') {
      return isMemberInActiveRoster(member, refDate);
    }
    if (statusFilter === 'left') {
      return !isMemberInActiveRoster(member, refDate);
    }
    if (statusFilter === 'unpaid_current') {
      if (!isMemberBillableForMonth(member, selectedYear, defaultReportMonth)) {
        return false;
      }
      const paid = row.monthlyEntries.get(defaultReportMonth)?.amount ?? 0;
      return paid < settings.monthly_fund_amount;
    }

    return true;
  });

  const isFiltered =
    Boolean(normalizedQuery) ||
    roleFilter !== 'all' ||
    statusFilter !== 'all' ||
    onlyUnpaidMonth ||
    selectedBranch !== 'all';

  const handleCopyReminder = async () => {
    const message =
      unpaidActiveRows.length === 0
        ? `[CLAN ACE SUN] QUỸ THÁNG ${targetMonth}/${selectedYear}: Tất cả thành viên hoạt động đã đóng quỹ!`
        : [
            `[CLAN ACE SUN] NHẮC ĐÓNG QUỸ THÁNG ${targetMonth}/${selectedYear}`,
            `Mức quỹ: ${formatVnd(settings.monthly_fund_amount)}/tháng`,
            `Còn ${unpaidActiveRows.length} thành viên chưa đóng:`,
            ...unpaidActiveRows.map((row, idx) => `${idx + 1}. ${row.member.ingame_name}`),
            'Anh em thu xếp đóng quỹ giúp BQT nhé!',
          ].join('\n');

    try {
      await navigator.clipboard.writeText(message);
      toast({
        variant: 'success',
        title: 'Đã copy tin nhắn nhắc đóng quỹ',
        description:
          unpaidActiveRows.length === 0
            ? `Tháng ${targetMonth}/${selectedYear} không còn thành viên nợ quỹ.`
            : `Đã sao chép danh sách ${unpaidActiveRows.length} thành viên chưa đóng tháng ${targetMonth}.`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Không thể sao chép',
        description: 'Trình duyệt không cho phép truy cập clipboard.',
      });
    }
  };

  const handleExportPng = async () => {
    if (!matrixRef.current) return;
    setExportingPng(true);
    try {
      await exportElementToPng(matrixRef.current, `quy-clan-${selectedYear}.png`);
      toast({
        variant: 'success',
        title: 'Đã tải ảnh PNG',
        description: `Đã xuất bảng quỹ năm ${selectedYear}.`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Xuất ảnh thất bại',
        description: 'Không thể tạo ảnh PNG từ ma trận thu quỹ.',
      });
    } finally {
      setExportingPng(false);
    }
  };

  // Resolve fresh entry references for open modals
  const activeCellEntry =
    cellModalState.entryId !== null
      ? (yearEntries.find((e) => e.id === cellModalState.entryId) ?? null)
      : cellModalState.member
        ? (yearEntries.find(
            (e) =>
              e.member_id === cellModalState.member!.id &&
              e.entry_type === 'monthly' &&
              e.month === cellModalState.month
          ) ?? null)
        : null;

  const activeDonationFineEntries = donationFineState.member
    ? yearEntries
        .filter(
          (e) =>
            e.member_id === donationFineState.member!.id &&
            e.entry_type === donationFineState.entryType
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    : [];

  const showUnpaidReminder = !loading && unpaidActiveRows.length > 0;
  const showPendingReminder = profile?.role === 'leader' && pendingCount > 0;
  const showCusReminder = hasCusThisWeek === false;
  const showReminderStrip = showUnpaidReminder || showPendingReminder || showCusReminder;

  return (
    <div className="flex flex-col gap-5">
      {showReminderStrip && (
        <div
          role="region"
          aria-label="Nhắc việc BQT"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[var(--brand-amber)]/35 bg-[var(--brand-amber)]/10 px-4 py-2.5 text-xs text-[var(--text-primary)]"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--brand-amber-strong)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Nhắc việc BQT:
          </span>

          {showUnpaidReminder && (
            <div className="flex items-center gap-2">
              <span>
                Còn <strong className="font-mono-data">{unpaidActiveRows.length}</strong> thành viên
                chưa đóng quỹ tháng {targetMonth}
              </span>
              <button
                type="button"
                onClick={() => setOnlyUnpaidMonth(true)}
                className="font-semibold text-[var(--brand-amber-strong)] underline-offset-2 hover:underline cursor-pointer"
              >
                Lọc chưa đóng
              </button>
            </div>
          )}

          {showPendingReminder && (
            <div className="flex items-center gap-2">
              <span>
                Có <strong className="font-mono-data">{pendingCount}</strong> tài khoản BQT đang chờ
                duyệt
              </span>
              <Link
                to="/admin"
                className="font-semibold text-[var(--brand-cobalt-strong)] underline-offset-2 hover:underline"
              >
                Duyệt ngay
              </Link>
            </div>
          )}

          {showCusReminder && (
            <div className="flex items-center gap-2">
              <span>Tuần này chưa chốt/lưu kết quả Custom</span>
              <Link
                to="/cus"
                className="font-semibold text-[var(--brand-cobalt-strong)] underline-offset-2 hover:underline"
              >
                Mở trang Custom
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Tổng quan &amp; Ma trận Thu quỹ {selectedYear}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Mức quỹ chuẩn:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {formatVnd(settings.monthly_fund_amount)}
            </span>
            /tháng • Nhấp vào từng ô tháng, ủng hộ hoặc tiền phạt để cập nhật.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void reload()}
            disabled={loading}
            aria-label="Tải lại dữ liệu quỹ"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => void handleExportPng()}
            disabled={exportingPng || loading}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{exportingPng ? 'Đang xuất...' : 'Tải ảnh PNG'}</span>
          </Button>
          <Button type="button" variant="primary" size="md" onClick={() => setQuickReportOpen(true)}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>Xuất báo cáo nhanh</span>
          </Button>
        </div>
      </div>

      <FundKpiCards
        year={selectedYear}
        kpis={kpis}
        openingBalance={settings.opening_balance}
      />

      {/* Toolbar: Search + Role Filter + Status Filter + Smart Reminder Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative sm:col-span-2 lg:col-span-6">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Tìm kiếm thành viên"
              placeholder="Tìm tên Ingame, ID Game hoặc Facebook..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="lg:col-span-3">
            <Select
              aria-label="Lọc theo chức vụ"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
            >
              <option value="all">Tất cả chức vụ</option>
              {CLAN_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </Select>
          </div>

          <div className="lg:col-span-3">
            <Select
              aria-label="Lọc theo trạng thái"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="unpaid_current">Chưa đóng đủ T{defaultReportMonth}</option>
              <option value="left">Đã rời clan</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="w-36">
            <Select
              aria-label="Chọn tháng nhắc quỹ"
              value={String(targetMonth)}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              {MONTHS.map((m) => (
                <option key={m} value={m}>
                  Tháng {m}
                </option>
              ))}
            </Select>
          </div>

          <Button
            type="button"
            variant={onlyUnpaidMonth ? 'primary' : 'secondary'}
            size="sm"
            aria-pressed={onlyUnpaidMonth}
            onClick={() => setOnlyUnpaidMonth((prev) => !prev)}
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            <span>
              Chưa đóng tháng {targetMonth} ({unpaidActiveRows.length})
            </span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void handleCopyReminder()}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>Copy nhắc đóng quỹ</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-3 text-sm text-[var(--status-unpaid)]"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => void reload()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading && members.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
          <span>Đang tải ma trận thu quỹ năm {selectedYear}...</span>
        </div>
      ) : (
        <FundMatrixTable
          year={selectedYear}
          rows={filteredRows}
          monthlyFee={settings.monthly_fund_amount}
          refDate={refDate}
          isFiltered={isFiltered}
          showBranchBadge={selectedBranch === 'all'}
          selectedMonth={targetMonth}
          onSelectMonth={setSelectedMonth}
          containerRef={matrixRef}
          onSelectMonthCell={(member, month, entry) =>
            setCellModalState({
              open: true,
              member,
              month,
              entryId: entry?.id ?? null,
            })
          }
          onSelectDonationFineCell={(member, entryType) =>
            setDonationFineState({
              open: true,
              member,
              entryType,
            })
          }
        />
      )}

      <FundCellModal
        open={cellModalState.open}
        onOpenChange={(open) => setCellModalState((prev) => ({ ...prev, open }))}
        member={cellModalState.member}
        year={selectedYear}
        month={cellModalState.month}
        entry={activeCellEntry}
        monthlyFee={settings.monthly_fund_amount}
        canCreate={canCreate}
        canEditDelete={canEditDelete}
        onInsert={async (amount, note) => {
          if (!cellModalState.member) return;
          await insertMonthlyFundEntry({
            memberId: cellModalState.member.id,
            year: selectedYear,
            month: cellModalState.month,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã lưu thu quỹ',
            description: `${cellModalState.member.ingame_name} — Tháng ${cellModalState.month}/${selectedYear}: ${formatVnd(amount)}`,
          });
        }}
        onUpdate={async (entryId, amount, note) => {
          await updateMonthlyFundEntry({
            entryId,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã cập nhật ô quỹ',
            description: `Số tiền mới: ${formatVnd(amount)}`,
          });
        }}
        onDelete={async (entryId) => {
          await deleteMonthlyFundEntry(entryId);
          toast({
            variant: 'success',
            title: 'Đã xoá ô quỹ',
            description: 'Bản ghi thu quỹ tháng đã được xoá.',
          });
        }}
      />

      <DonationFineModal
        open={donationFineState.open}
        onOpenChange={(open) => setDonationFineState((prev) => ({ ...prev, open }))}
        member={donationFineState.member}
        year={selectedYear}
        entryType={donationFineState.entryType}
        entries={activeDonationFineEntries}
        canCreate={canCreate}
        canEditDelete={canEditDelete}
        onInsert={async (amount, note) => {
          if (!donationFineState.member) return;
          await insertDonationOrFine({
            memberId: donationFineState.member.id,
            year: selectedYear,
            entryType: donationFineState.entryType,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title:
              donationFineState.entryType === 'donation'
                ? 'Đã thêm khoản ủng hộ'
                : 'Đã thêm tiền phạt',
            description: `${donationFineState.member.ingame_name}: ${formatVnd(amount)}`,
          });
        }}
        onUpdate={async (entryId, amount, note) => {
          await updateDonationOrFine({
            entryId,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã cập nhật giao dịch',
            description: `Số tiền mới: ${formatVnd(amount)}`,
          });
        }}
        onDelete={async (entryId) => {
          await deleteDonationOrFine(entryId);
          toast({
            variant: 'success',
            title: 'Đã xoá giao dịch',
          });
        }}
      />

      <QuickReportModal
        open={quickReportOpen}
        onOpenChange={setQuickReportOpen}
        year={selectedYear}
        defaultMonth={defaultReportMonth}
        monthlyFee={settings.monthly_fund_amount}
        members={members}
        yearEntries={yearEntries}
      />
    </div>
  );
}
