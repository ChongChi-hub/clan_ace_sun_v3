import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  LogIn,
  Receipt,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { formatVnd } from '../../lib/format';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { ClanBranch, PublicClanReport } from '../../types/database';
import { CLAN_BRANCH_LABELS } from '../auth/permissions';

const YEARS = [2026, 2027, 2028, 2029, 2030] as const;
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function getDefaultYear(): number {
  const current = new Date().getFullYear();
  if (current < 2026) return 2026;
  if (current > 2030) return 2030;
  return current;
}

function formatSpentDate(spentAt: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(spentAt.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(spentAt);
  if (Number.isNaN(parsed.getTime())) {
    return spentAt;
  }
  return parsed.toLocaleDateString('vi-VN');
}

function getRankBadge(rank: number) {
  if (rank === 1) {
    return <Badge variant="warning">Top 1</Badge>;
  }
  if (rank === 2) {
    return <Badge variant="cobalt">Top 2</Badge>;
  }
  if (rank === 3) {
    return <Badge variant="success">Top 3</Badge>;
  }
  return <Badge variant="neutral">#{rank}</Badge>;
}

/**
 * Standalone public read-only transparency portal for CLAN ACE SUN (`/public`).
 * Displays annual fund KPIs, personal monthly fund lookup, TTV leaderboard, and expenses.
 */
export function PublicPortalPage() {
  const [selectedYear, setSelectedYear] = useState<number>(getDefaultYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<'all' | ClanBranch>('all');
  const [report, setReport] = useState<PublicClanReport | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(
    isSupabaseConfigured
      ? null
      : 'Hệ thống chưa cấu hình kết nối Supabase nên chưa thể tải dữ liệu công khai.'
  );
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void supabase
      .rpc('get_public_clan_report', {
        p_year: selectedYear,
        p_month: selectedMonth,
      })
      .then(({ data, error: rpcError }) => {
        if (cancelled) return;

        if (rpcError) {
          setError(`Không thể tải báo cáo công khai: ${rpcError.message}`);
          setReport(null);
        } else if (!data) {
          setError('Chưa có dữ liệu báo cáo cho kỳ đã chọn.');
          setReport(null);
        } else {
          setReport(data as PublicClanReport);
        }
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedYear, selectedMonth, reloadNonce]);

  const { totalIncome, totalExpenses, currentBalance } = useMemo(() => {
    const opening = Number(report?.settings?.opening_balance ?? 0);
    const income = (report?.fund_entries ?? []).reduce(
      (sum, entry) => sum + Number(entry.amount || 0),
      0
    );
    const expensesSum = (report?.expenses ?? []).reduce(
      (sum, expense) => sum + Number(expense.amount || 0),
      0
    );
    return {
      totalIncome: income,
      totalExpenses: expensesSum,
      currentBalance: opening + income - expensesSum,
    };
  }, [report]);

  const memberById = useMemo(() => {
    const map = new Map<string, PublicClanReport['members'][number]>();
    for (const member of report?.members ?? []) {
      map.set(member.id, member);
    }
    return map;
  }, [report]);

  const monthlyPaidByMember = useMemo(() => {
    const map = new Map<string, Set<number>>();
    for (const entry of report?.fund_entries ?? []) {
      if (entry.entry_type !== 'monthly' || entry.month === null || Number(entry.amount) <= 0) {
        continue;
      }
      let monthsSet = map.get(entry.member_id);
      if (!monthsSet) {
        monthsSet = new Set<number>();
        map.set(entry.member_id, monthsSet);
      }
      monthsSet.add(entry.month);
    }
    return map;
  }, [report]);

  const filteredActiveMembers = useMemo(() => {
    const activeMembers = (report?.members ?? []).filter((m) => {
      if (!m.is_active) return false;
      if (branchFilter !== 'all') {
        return (m.branch ?? 'nhanh_1') === branchFilter;
      }
      return true;
    });
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return activeMembers;
    }
    return activeMembers.filter((m) =>
      m.ingame_name.toLowerCase().includes(normalizedQuery)
    );
  }, [report, searchQuery, branchFilter]);

  const ttvLeaderboard = useMemo(() => {
    return (report?.ttv_records ?? [])
      .filter((record) => Number(record.count) > 0)
      .map((record) => {
        const member = memberById.get(record.member_id);
        return {
          member_id: record.member_id,
          ingame_name: member?.ingame_name ?? 'Thành viên ẩn danh',
          branch: member?.branch,
          count: Number(record.count),
        };
      })
      .sort((a, b) => b.count - a.count || a.ingame_name.localeCompare(b.ingame_name, 'vi'));
  }, [report, memberById]);

  const sortedExpenses = useMemo(() => {
    return [...(report?.expenses ?? [])].sort((a, b) =>
      b.spent_at.localeCompare(a.spent_at)
    );
  }, [report]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="./icons/icon-192.png"
              alt="CLAN ACE SUN Logo"
              className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-[var(--brand-amber)]/40"
            />
            <div>
              <h1 className="font-mono text-sm font-bold tracking-wide text-[var(--text-primary)] sm:text-base">
                CLAN ACE SUN — CỔNG MINH BẠCH CÔNG KHAI
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Tra cứu quỹ clan, chi tiêu minh bạch và bảng xếp hạng Đua Top TTV
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              aria-label="Chọn năm"
              value={String(selectedYear)}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              containerClassName="w-28"
            >
              {YEARS.map((year) => (
                <option key={year} value={year}>
                  Năm {year}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Chọn tháng"
              value={String(selectedMonth)}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              containerClassName="w-32"
            >
              {MONTHS.map((month) => (
                <option key={month} value={month}>
                  Tháng {month}
                </option>
              ))}
            </Select>

            <Link
              to="/login"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--brand-amber)] px-4 text-sm font-medium text-[var(--on-accent)] transition-colors hover:bg-[var(--brand-amber-strong)]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Đăng nhập BQT</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Error / Unconfigured State */}
        {error && (
          <Card className="border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)]">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--status-unpaid)]" aria-hidden="true" />
                <p className="text-sm font-medium text-[var(--text-primary)]">{error}</p>
              </div>
              {isSupabaseConfigured && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setReloadNonce((n) => n + 1)}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Thử lại
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Loading Banner */}
        {loading && (
          <div
            role="status"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-muted)]"
          >
            Đang tải dữ liệu minh bạch tháng {selectedMonth}/{selectedYear}...
          </div>
        )}

        {/* KPI Summary Cards */}
        <section aria-label="Tổng quan tài chính" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription>Tổng thu năm {selectedYear}</CardDescription>
              <TrendingUp className="h-4 w-4 text-[var(--status-paid)]" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-data text-2xl font-bold text-[var(--status-paid)]">
                {formatVnd(totalIncome)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription>Tổng chi năm {selectedYear}</CardDescription>
              <TrendingDown className="h-4 w-4 text-[var(--status-unpaid)]" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-data text-2xl font-bold text-[var(--status-unpaid)]">
                {formatVnd(totalExpenses)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardDescription>Tồn quỹ hiện tại</CardDescription>
              <Wallet className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
            </CardHeader>
            <CardContent>
              <p className="font-mono-data text-2xl font-bold text-[var(--brand-amber-strong)]">
                {formatVnd(currentBalance)}
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Main Grid: Personal Fund Check & TTV Leaderboard */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Personal Fund Check */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle>Kiểm tra đóng quỹ cá nhân</CardTitle>
              <CardDescription>
                Tra cứu trạng thái đóng quỹ tháng {selectedMonth}/{selectedYear} và số tháng đã đóng trong năm
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Tìm theo tên ingame"
                    placeholder="Nhập tên ingame để tra cứu..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                <Select
                  aria-label="Lọc nhánh"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value as 'all' | ClanBranch)}
                  containerClassName="sm:w-40"
                >
                  <option value="all">Tất cả nhánh</option>
                  <option value="nhanh_1">Nhánh 1</option>
                  <option value="nhanh_2">Nhánh 2</option>
                </Select>
              </div>

              {filteredActiveMembers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                  {loading
                    ? 'Đang tải danh sách thành viên...'
                    : searchQuery.trim()
                      ? `Không tìm thấy thành viên nào khớp với "${searchQuery.trim()}".`
                      : branchFilter !== 'all'
                        ? `Không có thành viên đang hoạt động trong ${CLAN_BRANCH_LABELS[branchFilter]}.`
                        : 'Chưa có dữ liệu thành viên đang hoạt động.'}
                </div>
              ) : (
                <div className="max-h-96 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-lg border border-[var(--border-subtle)]">
                  {filteredActiveMembers.map((member) => {
                    const paidMonths = monthlyPaidByMember.get(member.id);
                    const paidCount = paidMonths?.size ?? 0;
                    const isPaidSelectedMonth = paidMonths?.has(selectedMonth) ?? false;

                    return (
                      <div
                        key={member.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm hover:bg-[var(--bg-elevated)]/50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate font-medium text-[var(--text-primary)]">
                              {member.ingame_name}
                            </p>
                            {member.branch && (
                              <Badge
                                variant={member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                                className="shrink-0 text-[10px] px-1.5 py-0"
                              >
                                {CLAN_BRANCH_LABELS[member.branch]}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-[var(--text-muted)]">
                            {member.clan_role} • Đã đóng{' '}
                            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
                              {paidCount}/12
                            </span>{' '}
                            tháng năm {selectedYear}
                          </p>
                        </div>

                        {isPaidSelectedMonth ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Đã đóng T{selectedMonth}
                          </Badge>
                        ) : (
                          <Badge variant="danger">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Chưa đóng T{selectedMonth}
                          </Badge>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* TTV Leaderboard */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-[var(--brand-amber)]" aria-hidden="true" />
                <CardTitle>Bảng xếp hạng Đua Top TTV tháng {selectedMonth}</CardTitle>
              </div>
              <CardDescription>
                Thống kê thành tích tuyển thành viên tháng {selectedMonth}/{selectedYear}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {ttvLeaderboard.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                  {loading
                    ? 'Đang tải bảng xếp hạng...'
                    : `Chưa có dữ liệu Đua Top TTV cho tháng ${selectedMonth}/${selectedYear}.`}
                </div>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)] rounded-lg border border-[var(--border-subtle)]">
                  {ttvLeaderboard.map((item, idx) => {
                    const rank = idx + 1;
                    return (
                      <div
                        key={item.member_id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          {getRankBadge(rank)}
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {item.ingame_name}
                          </span>
                          {item.branch && (
                            <Badge
                              variant={item.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                              className="shrink-0 text-[10px] px-1.5 py-0"
                            >
                              {CLAN_BRANCH_LABELS[item.branch]}
                            </Badge>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 font-mono-data font-semibold text-[var(--brand-amber-strong)]">
                          {rank <= 3 && <Award className="h-4 w-4" aria-hidden="true" />}
                          <span>{item.count} TV</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Transparent Expenses List */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-[var(--brand-cobalt-strong)]" aria-hidden="true" />
              <CardTitle>Danh sách Chi tiêu minh bạch năm {selectedYear}</CardTitle>
            </div>
            <CardDescription>
              Toàn bộ các khoản chi quỹ clan được công khai theo năm {selectedYear}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sortedExpenses.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                {loading
                  ? 'Đang tải danh sách chi tiêu...'
                  : `Chưa có khoản chi tiêu nào được ghi nhận trong năm ${selectedYear}.`}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-left text-sm">
                  <thead className="bg-[var(--bg-elevated)] text-xs uppercase text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Ngày chi</th>
                      <th className="px-4 py-3 font-medium">Nội dung chi</th>
                      <th className="px-4 py-3 font-medium">Danh mục</th>
                      <th className="px-4 py-3 text-right font-medium">Số tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {sortedExpenses.map((expense) => (
                      <tr key={expense.id} className="hover:bg-[var(--bg-elevated)]/40">
                        <td className="whitespace-nowrap px-4 py-3 font-mono-data text-xs text-[var(--text-muted)]">
                          {formatSpentDate(expense.spent_at)}
                        </td>
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                          {expense.title}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <Badge variant="neutral">{expense.category}</Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono-data font-semibold text-[var(--status-unpaid)]">
                          {formatVnd(expense.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
