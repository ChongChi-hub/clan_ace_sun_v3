import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Switch } from '../../components/ui/Switch';
import { useToast } from '../../components/ui/Toast';
import { formatVnd } from '../../lib/format';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type {
  ClanSettings,
  PermissionKey,
  Profile,
  StaffBranchScope,
  UserRole,
  UserStatus,
} from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { isLeader, STAFF_BRANCH_LABELS } from '../auth/permissions';

type StatusFilter = 'all' | UserStatus;

const PERMISSION_ITEMS: Array<{ key: PermissionKey; label: string; description: string }> = [
  { key: 'can_manage_members', label: 'Quản lý Thành viên', description: 'Thêm, sửa, báo rời clan' },
  { key: 'can_create_fund', label: 'Điền / Tạo thu quỹ', description: 'Tích quỹ tháng, ủng hộ, phạt' },
  { key: 'can_edit_delete_fund', label: 'Sửa / Xoá thu quỹ', description: 'Chỉnh sửa hoặc xoá ô quỹ đã ghi' },
  { key: 'can_manage_expenses', label: 'Quản lý Chi quỹ', description: 'Tạo, sửa, xoá khoản chi & bill' },
  { key: 'can_manage_ttv', label: 'Quản lý Đua Top TTV', description: 'Cập nhật điểm tuyển thành viên' },
];

const STATUS_META: Record<UserStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: 'Chờ duyệt', variant: 'warning' },
  active: { label: 'Đang hoạt động', variant: 'success' },
  disabled: { label: 'Đã khoá', variant: 'danger' },
};

const ROLE_ORDER: Record<UserRole, number> = {
  leader: 0,
  co_leader: 1,
  qtv: 2,
};

const STATUS_ORDER: Record<UserStatus, number> = {
  pending: 0,
  active: 1,
  disabled: 2,
};

function sortProfiles(list: Profile[]): Profile[] {
  return [...list].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      a.display_name.localeCompare(b.display_name, 'vi')
  );
}

function AdminAccessDeniedView() {
  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)]">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>Không có quyền truy cập</CardTitle>
            <CardDescription>
              Chỉ Leader mới có quyền truy cập trang Phân quyền &amp; Cài đặt.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}

/**
 * Leader-only Admin & Clan Settings console (`/admin`).
 * Double-gated with `ProtectedRoute requiredRole="leader"` and an internal `isLeader(profile)` check.
 */
export function AdminSettingsPage() {
  const { profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const leaderAllowed = isLeader(profile);

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingUserIds, setSavingUserIds] = useState<Record<string, boolean>>({});

  const [monthlyFundInput, setMonthlyFundInput] = useState('50000');
  const [openingBalanceInput, setOpeningBalanceInput] = useState('0');
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadAdminData = useCallback(async () => {
    if (!leaderAllowed) {
      setLoading(false);
      return;
    }

    const seq = ++requestSeqRef.current;
    setLoading(true);
    setLoadError(null);

    try {
      const [fetchedProfiles, settingsRes] = await Promise.all([
        fetchAllPages<Profile>(
          (from, to) =>
            supabase
              .from('profiles')
              .select('*')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(from, to),
          'Không thể tải danh sách tài khoản BQT.'
        ),
        supabase.from('clan_settings').select('*').eq('id', 1).maybeSingle(),
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      if (settingsRes.error) {
        throw new Error(settingsRes.error.message || 'Không thể tải cấu hình quỹ Clan.');
      }

      setProfiles(sortProfiles(fetchedProfiles));
      const settings = settingsRes.data as ClanSettings | null;
      if (settings) {
        setMonthlyFundInput(String(settings.monthly_fund_amount));
        setOpeningBalanceInput(String(settings.opening_balance));
      }
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setLoadError(err instanceof Error ? err.message : 'Không thể tải dữ liệu quản trị.');
      setLoading(false);
    }
  }, [leaderAllowed]);

  useEffect(() => {
    mountedRef.current = true;
    void loadAdminData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadAdminData]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: profiles.length,
      pending: 0,
      active: 0,
      disabled: 0,
    };
    for (const item of profiles) {
      counts[item.status] += 1;
    }
    return counts;
  }, [profiles]);

  const filteredProfiles = useMemo(() => {
    if (statusFilter === 'all') {
      return profiles;
    }
    return profiles.filter((item) => item.status === statusFilter);
  }, [profiles, statusFilter]);

  const updateProfileField = async (target: Profile, patch: Partial<Profile>, successMessage: string) => {
    if (!leaderAllowed) return;
    if (target.id === profile?.id && (patch.role !== undefined || patch.status !== undefined)) {
      toast({
        variant: 'warning',
        title: 'Thao tác bị khoá',
        description: 'Leader không thể tự hạ vai trò hoặc tự khoá tài khoản của chính mình.',
      });
      return;
    }

    setSavingUserIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', target.id)
        .select()
        .single();

      if (error) {
        throw new Error(error.message || 'Không thể cập nhật tài khoản BQT.');
      }

      const updatedRow = (data as Profile | null) ?? { ...target, ...patch };
      if (mountedRef.current) {
        setProfiles((prev) => sortProfiles(prev.map((item) => (item.id === target.id ? updatedRow : item))));
        toast({
          variant: 'success',
          title: successMessage,
          description: `${target.display_name} (@${target.username})`,
        });
      }

      if (target.id === profile?.id) {
        await refreshProfile();
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Cập nhật thất bại',
        description: err instanceof Error ? err.message : 'Vui lòng thử lại sau.',
      });
    } finally {
      if (mountedRef.current) {
        setSavingUserIds((prev) => ({ ...prev, [target.id]: false }));
      }
    }
  };

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!leaderAllowed) return;

    const parsedFund = Number(monthlyFundInput);
    const parsedBalance = Number(openingBalanceInput);

    if (monthlyFundInput.trim() === '' || !Number.isFinite(parsedFund) || Math.round(parsedFund) <= 0) {
      setSettingsError('Mức quỹ tháng mặc định phải là số nguyên lớn hơn 0 đ.');
      return;
    }

    if (openingBalanceInput.trim() === '' || !Number.isFinite(parsedBalance)) {
      setSettingsError('Số dư đầu kỳ phải là số hợp lệ.');
      return;
    }

    const nextMonthlyAmount = Math.round(parsedFund);
    const nextOpeningBalance = Math.round(parsedBalance);

    setSettingsError(null);
    setSavingSettings(true);

    try {
      const { data, error } = await supabase
        .from('clan_settings')
        .update({
          monthly_fund_amount: nextMonthlyAmount,
          opening_balance: nextOpeningBalance,
        })
        .eq('id', 1)
        .select()
        .single();

      if (error) {
        throw new Error(error.message || 'Không thể lưu cấu hình quỹ Clan.');
      }

      const saved = data as ClanSettings | null;
      if (mountedRef.current) {
        setMonthlyFundInput(String(saved?.monthly_fund_amount ?? nextMonthlyAmount));
        setOpeningBalanceInput(String(saved?.opening_balance ?? nextOpeningBalance));
        toast({
          variant: 'success',
          title: 'Đã lưu cài đặt quỹ Clan',
          description: `Mức quỹ: ${formatVnd(nextMonthlyAmount)} · Số dư đầu kỳ: ${formatVnd(nextOpeningBalance)}`,
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Không thể lưu cấu hình quỹ Clan.';
      if (mountedRef.current) {
        setSettingsError(message);
        toast({
          variant: 'error',
          title: 'Lưu cài đặt thất bại',
          description: message,
        });
      }
    } finally {
      if (mountedRef.current) {
        setSavingSettings(false);
      }
    }
  };

  if (!leaderAllowed) {
    return <AdminAccessDeniedView />;
  }

  const parsedFundPreview = Number(monthlyFundInput);
  const parsedBalancePreview = Number(openingBalanceInput);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Phân quyền BQT &amp; Cài đặt Clan
            </h1>
            <Badge variant="warning">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Chỉ dành cho Leader
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Duyệt tài khoản BQT mới, cấp 5 quyền chức năng chi tiết và điều chỉnh mức quỹ hàng tháng.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={() => void loadAdminData()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      {loadError && (
        <Card className="border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)]">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p role="alert" className="text-sm font-medium text-[var(--status-unpaid)]">
              {loadError}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void loadAdminData()}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Clan Settings Panel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
            Cài đặt mức quỹ &amp; Số dư đầu kỳ
          </CardTitle>
          <CardDescription>
            Mức quỹ mặc định áp dụng cho các ô thu quỹ tháng; số dư đầu kỳ cộng trực tiếp vào tổng quỹ hiện tại.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSettings} noValidate className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Input
                type="number"
                inputMode="numeric"
                step="1000"
                label="Mức quỹ tháng mặc định (VNĐ)"
                value={monthlyFundInput}
                onChange={(e) => {
                  setMonthlyFundInput(e.target.value);
                  if (settingsError) setSettingsError(null);
                }}
                hint={
                  Number.isFinite(parsedFundPreview) && parsedFundPreview > 0
                    ? `Hiển thị: ${formatVnd(Math.round(parsedFundPreview))}`
                    : 'Nhập số nguyên dương (VNĐ)'
                }
                disabled={loading || savingSettings}
                className="font-mono-data"
              />

              <Input
                type="number"
                inputMode="numeric"
                step="1000"
                label="Số dư đầu kỳ (VNĐ)"
                value={openingBalanceInput}
                onChange={(e) => {
                  setOpeningBalanceInput(e.target.value);
                  if (settingsError) setSettingsError(null);
                }}
                hint={
                  Number.isFinite(parsedBalancePreview)
                    ? `Hiển thị: ${formatVnd(Math.round(parsedBalancePreview))}`
                    : 'Nhập số nguyên (VNĐ)'
                }
                disabled={loading || savingSettings}
                className="font-mono-data"
              />
            </div>

            {settingsError && (
              <p role="alert" className="text-xs font-medium text-[var(--status-unpaid)]">
                {settingsError}
              </p>
            )}

            <div className="flex justify-end">
              <Button type="submit" loading={savingSettings} disabled={loading}>
                <Save className="h-4 w-4" aria-hidden="true" />
                Lưu cài đặt quỹ
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* BQT Accounts & Permissions Panel */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Tài khoản BQT &amp; Phân quyền chi tiết</CardTitle>
              <CardDescription>
                Phê duyệt tài khoản đăng ký mới và bật/tắt 5 quyền thao tác cho Co-Leader / QTV.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái tài khoản">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'pending', label: 'Chờ duyệt' },
                  { id: 'active', label: 'Đang hoạt động' },
                  { id: 'disabled', label: 'Đã khoá' },
                ] as const
              ).map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <Button
                    key={tab.id}
                    size="sm"
                    variant={active ? 'primary' : 'secondary'}
                    onClick={() => setStatusFilter(tab.id)}
                  >
                    {tab.label} ({statusCounts[tab.id]})
                  </Button>
                );
              })}
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Đang tải danh sách tài khoản BQT...
            </div>
          ) : filteredProfiles.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">
              Không có tài khoản nào trong nhóm trạng thái này.
            </div>
          ) : (
            filteredProfiles.map((row) => {
              const isSelf = row.id === profile?.id;
              const isRowLeader = row.role === 'leader';
              const isBusy = Boolean(savingUserIds[row.id]);
              const statusMeta = STATUS_META[row.status];

              return (
                <div
                  key={row.id}
                  data-testid={`profile-row-${row.id}`}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold text-[var(--text-primary)]">
                          {row.display_name}
                        </span>
                        <span className="font-mono-data text-xs text-[var(--text-muted)]">
                          @{row.username}
                        </span>
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        {isSelf && <Badge variant="cobalt">Bạn</Badge>}
                      </div>
                      {isRowLeader && (
                        <p className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Tài khoản Leader mặc định có toàn quyền và được bảo vệ khỏi tự hạ quyền / tự khoá.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isRowLeader ? (
                        <>
                          <Badge variant="warning">Leader</Badge>
                          <Badge variant="cobalt">Toàn quyền (2 nhánh)</Badge>
                        </>
                      ) : (
                        <>
                          <div className="w-40">
                            <Select
                              aria-label={`Vai trò của ${row.display_name}`}
                              value={row.role}
                              disabled={isSelf || isBusy}
                              onChange={(e) => {
                                const nextRole = e.target.value as 'co_leader' | 'qtv';
                                void updateProfileField(
                                  row,
                                  { role: nextRole },
                                  `Đã đổi vai trò thành ${nextRole === 'co_leader' ? 'Co-Leader' : 'QTV'}`
                                );
                              }}
                            >
                              <option value="co_leader">Co-Leader</option>
                              <option value="qtv">QTV</option>
                            </Select>
                          </div>

                          <div className="w-40">
                            <Select
                              aria-label={`Nhánh của ${row.display_name}`}
                              value={row.branch ?? 'all'}
                              disabled={isSelf || isBusy}
                              onChange={(e) => {
                                const nextBranch = e.target.value as StaffBranchScope;
                                void updateProfileField(
                                  row,
                                  { branch: nextBranch },
                                  `Đã đổi nhánh quản lý thành ${STAFF_BRANCH_LABELS[nextBranch]}`
                                );
                              }}
                            >
                              <option value="nhanh_1">Nhánh 1</option>
                              <option value="nhanh_2">Nhánh 2</option>
                              <option value="all">Cả 2 nhánh</option>
                            </Select>
                          </div>
                        </>
                      )}

                      {row.status === 'pending' && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={isSelf || isBusy}
                            onClick={() =>
                              void updateProfileField(row, { status: 'active' }, 'Đã duyệt tài khoản')
                            }
                          >
                            <UserCheck className="h-4 w-4" aria-hidden="true" />
                            Duyệt
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={isSelf || isBusy}
                            onClick={() =>
                              void updateProfileField(row, { status: 'disabled' }, 'Đã từ chối tài khoản')
                            }
                          >
                            <UserX className="h-4 w-4" aria-hidden="true" />
                            Từ chối
                          </Button>
                        </>
                      )}

                      {row.status === 'active' && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isSelf || isRowLeader || isBusy}
                          title={
                            isSelf || isRowLeader
                              ? 'Không thể khoá tài khoản Leader'
                              : 'Khoá quyền đăng nhập tài khoản này'
                          }
                          onClick={() =>
                            void updateProfileField(row, { status: 'disabled' }, 'Đã khoá tài khoản')
                          }
                        >
                          <UserX className="h-4 w-4" aria-hidden="true" />
                          Khoá tài khoản
                        </Button>
                      )}

                      {row.status === 'disabled' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={isSelf || isBusy}
                          onClick={() =>
                            void updateProfileField(row, { status: 'active' }, 'Đã kích hoạt lại tài khoản')
                          }
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Kích hoạt lại
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                    {PERMISSION_ITEMS.map((perm) => {
                      const checked = isRowLeader ? true : Boolean(row[perm.key]);
                      return (
                        <div
                          key={perm.key}
                          className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                              {perm.label}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {perm.description}
                            </p>
                          </div>
                          <Switch
                            aria-label={`${perm.label} - ${row.display_name}`}
                            checked={checked}
                            disabled={isRowLeader || isBusy}
                            onCheckedChange={(nextChecked) =>
                              void updateProfileField(
                                row,
                                { [perm.key]: nextChecked },
                                `${nextChecked ? 'Đã bật' : 'Đã tắt'} ${perm.label}`
                              )
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
