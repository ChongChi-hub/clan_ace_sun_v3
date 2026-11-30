import { Scale, TrendingDown, TrendingUp, Users, Wallet } from 'lucide-react';
import { Card, CardContent } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import type { FundSummaryKpis } from '../../lib/clan-rules';
import { formatVnd } from '../../lib/format';

export interface FundKpiCardsProps {
  year: number;
  kpis: FundSummaryKpis;
  openingBalance: number;
}

/** Five summary KPI cards showing active roster counts, year-scoped income/expense/net, and all-time cash balance. */
export function FundKpiCards({ year, kpis, openingBalance }: FundKpiCardsProps) {
  const netPositive = kpis.yearNet >= 0;
  const balancePositive = kpis.cumulativeBalance >= 0;

  return (
    <section
      aria-label="Chỉ số tổng quan quỹ"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Thành viên hoạt động
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-cobalt)]/15 text-[var(--brand-cobalt-strong)]">
              <Users className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono-data text-xl font-bold text-[var(--text-primary)]">
            {kpis.activeMemberCount}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            BQT:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {kpis.activeStaffCount}
            </span>{' '}
            thành viên
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Tổng Thu (năm {year})
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--status-paid-bg)] text-[var(--status-paid)]">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono-data text-xl font-bold text-[var(--status-paid)]">
            {formatVnd(kpis.yearIncome)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Quỹ tháng, ủng hộ &amp; tiền phạt
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Tổng Chi (năm {year})
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)]">
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p className="mt-2 font-mono-data text-xl font-bold text-[var(--status-unpaid)]">
            {formatVnd(kpis.yearExpense)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Khoản chi Clan năm {year}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Chênh lệch năm {year}
            </span>
            <span
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-lg',
                netPositive
                  ? 'bg-[var(--status-paid-bg)] text-[var(--status-paid)]'
                  : 'bg-[var(--status-unpaid-bg)] text-[var(--status-unpaid)]'
              )}
            >
              <Scale className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p
            className={cn(
              'mt-2 font-mono-data text-xl font-bold',
              netPositive ? 'text-[var(--status-paid)]' : 'text-[var(--status-unpaid)]'
            )}
          >
            {formatVnd(kpis.yearNet)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Thu năm {year} - Chi năm {year}
          </p>
        </CardContent>
      </Card>

      <Card className="border-[var(--brand-amber)]/40">
        <CardContent className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Số dư quỹ hiện có
            </span>
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--status-warning-bg)] text-[var(--brand-amber)]">
              <Wallet className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <p
            className={cn(
              'mt-2 font-mono-data text-xl font-bold',
              balancePositive ? 'text-[var(--brand-amber-strong)]' : 'text-[var(--status-unpaid)]'
            )}
          >
            {formatVnd(kpis.cumulativeBalance)}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Cộng dồn (đầu kỳ{' '}
            <span className="font-mono-data">{formatVnd(openingBalance)}</span>)
          </p>
        </CardContent>
      </Card>
    </section>
  );
}
