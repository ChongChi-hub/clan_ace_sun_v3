import { useEffect, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { isMemberBillableForMonth, isMemberInActiveRoster } from '../../lib/clan-rules';
import { cn } from '../../lib/cn';
import { formatVnd, safeExternalUrl } from '../../lib/format';
import type { ClanRole, EntryType, FundEntry, Member } from '../../types/database';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface MemberMatrixRow {
  member: Member;
  monthlyEntries: Map<number, FundEntry>;
  donationEntries: FundEntry[];
  fineEntries: FundEntry[];
  donationTotal: number;
  fineTotal: number;
  rowTotal: number;
}

export interface FundMatrixTableProps {
  year: number;
  rows: MemberMatrixRow[];
  monthlyFee: number;
  refDate: Date;
  isFiltered: boolean;
  showBranchBadge?: boolean;
  selectedMonth?: number;
  onSelectMonth?: (month: number) => void;
  containerRef?: RefObject<HTMLDivElement | null>;
  onSelectMonthCell: (member: Member, month: number, entry: FundEntry | null) => void;
  onSelectDonationFineCell: (
    member: Member,
    entryType: Extract<EntryType, 'donation' | 'fine'>,
    entries: FundEntry[]
  ) => void;
}

function getRoleBadgeVariant(role: ClanRole) {
  if (role === 'Leader') return 'warning' as const;
  if (role === 'Co-Leader' || role === 'QTV') return 'cobalt' as const;
  return 'neutral' as const;
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(max-width: 767px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

/**
 * Dense sticky-column Fund Income Matrix (`STT`, `Tên Ingame`, `ID Game`, `Facebook`, `Chức vụ`,
 * `T1..T12`, `Ủng hộ`, `Tiền phạt`, `Tổng đóng góp`) with a reconciled `TỔNG CỘNG` footer row.
 */
export function FundMatrixTable({
  year,
  rows,
  monthlyFee,
  refDate,
  isFiltered,
  showBranchBadge = true,
  selectedMonth,
  onSelectMonth,
  containerRef,
  onSelectMonthCell,
  onSelectDonationFineCell,
}: FundMatrixTableProps) {
  const isMobile = useIsMobileViewport();
  const [localMonth, setLocalMonth] = useState(() => new Date().getMonth() + 1);
  const activeMonth = selectedMonth ?? localMonth;
  const setActiveMonth = (nextMonth: number) => {
    if (onSelectMonth) {
      onSelectMonth(nextMonth);
    } else {
      setLocalMonth(nextMonth);
    }
  };

  // Derive column totals during render without useEffect state duplication
  const monthTotals = new Array<number>(12).fill(0);
  let totalDonation = 0;
  let totalFine = 0;
  let grandTotal = 0;

  for (const row of rows) {
    for (let i = 0; i < 12; i += 1) {
      monthTotals[i] += row.monthlyEntries.get(i + 1)?.amount ?? 0;
    }
    totalDonation += row.donationTotal;
    totalFine += row.fineTotal;
    grandTotal += row.rowTotal;
  }

  return (
    <div
      ref={containerRef}
      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--card-shadow)] overflow-hidden"
    >
      {isMobile && (
        <div className="md:hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveMonth(activeMonth <= 1 ? 12 : activeMonth - 1)}
              aria-label="Tháng trước"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <div className="text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Tháng {activeMonth}/{year}
              </p>
              <p className="font-mono-data text-[11px] text-[var(--text-muted)]">
                Tổng tháng: {formatVnd(monthTotals[activeMonth - 1] ?? 0)}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveMonth(activeMonth >= 12 ? 1 : activeMonth + 1)}
              aria-label="Tháng sau"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                {isFiltered
                  ? 'Không tìm thấy thành viên nào khớp bộ lọc hiện tại.'
                  : `Chưa có thành viên nào trong bảng thu quỹ năm ${year}.`}
              </p>
            ) : (
              rows.map((row) => {
                const { member } = row;
                const entry = row.monthlyEntries.get(activeMonth) ?? null;
                const billable = isMemberBillableForMonth(member, year, activeMonth);
                const isPaidFull = Boolean(entry && entry.amount >= monthlyFee);
                const isUnderpaid = Boolean(entry && entry.amount < monthlyFee);

                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-medium text-sm text-[var(--text-primary)]">
                          {member.ingame_name}
                        </span>
                        {(member.branch === 'nhanh_2' || (member.branch && showBranchBadge)) && (
                          <Badge
                            variant={member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                            className="text-[10px] px-1.5 py-0 shrink-0"
                          >
                            {member.branch === 'nhanh_2' ? 'N2' : 'N1'}
                          </Badge>
                        )}
                        <Badge variant={getRoleBadgeVariant(member.clan_role)}>
                          {member.clan_role}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {isPaidFull && <Badge variant="success">Đã đóng ({formatVnd(entry!.amount)})</Badge>}
                        {isUnderpaid && (
                          <Badge variant="warning">Đóng thiếu ({formatVnd(entry!.amount)})</Badge>
                        )}
                        {!entry && billable && <Badge variant="danger">Chưa đóng</Badge>}
                        {!entry && !billable && <Badge variant="neutral">Chưa tính phí</Badge>}
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant={isPaidFull ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => onSelectMonthCell(member, activeMonth, entry)}
                    >
                      {entry ? 'Xem / Sửa' : 'Thu quỹ'}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              <th
                scope="col"
                className="sticky left-0 z-20 w-12 min-w-[3rem] bg-[var(--bg-elevated)] px-3 py-3 text-center font-semibold"
              >
                STT
              </th>
              <th
                scope="col"
                className="sticky left-12 z-20 min-w-[165px] border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3 font-semibold"
              >
                Tên Ingame
              </th>
              <th scope="col" className="min-w-[100px] px-3 py-3 font-semibold">
                ID Game
              </th>
              <th scope="col" className="min-w-[140px] px-3 py-3 font-semibold">
                Facebook
              </th>
              <th scope="col" className="min-w-[130px] px-3 py-3 font-semibold">
                Chức vụ
              </th>
              {MONTHS.map((m) => (
                <th
                  key={m}
                  scope="col"
                  className="min-w-[92px] px-2 py-3 text-right font-mono-data font-semibold"
                >
                  T{m}
                </th>
              ))}
              <th
                scope="col"
                className="min-w-[104px] px-3 py-3 text-right font-semibold text-[var(--status-paid)]"
              >
                Ủng hộ
              </th>
              <th
                scope="col"
                className="min-w-[104px] px-3 py-3 text-right font-semibold text-[var(--status-warning)]"
              >
                Tiền phạt
              </th>
              <th
                scope="col"
                className="min-w-[120px] border-l border-[var(--border-subtle)] px-3 py-3 text-right font-semibold text-[var(--text-primary)]"
              >
                Tổng đóng góp
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border-subtle)]">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={20}
                  className="px-4 py-10 text-center text-sm text-[var(--text-muted)]"
                >
                  {isFiltered
                    ? 'Không tìm thấy thành viên nào khớp bộ lọc hiện tại.'
                    : `Chưa có thành viên nào trong bảng thu quỹ năm ${year}.`}
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const { member } = row;
                const activeInRoster = isMemberInActiveRoster(member, refDate);
                const leavingEndOfMonth = !member.is_active && activeInRoster;
                const safeFacebookUrl = safeExternalUrl(member.facebook_url);

                return (
                  <tr
                    key={member.id}
                    className="group transition-colors duration-150 hover:bg-[var(--table-row-hover)]"
                  >
                    <td className="sticky left-0 z-10 w-12 min-w-[3rem] bg-[var(--bg-surface)] px-3 py-2.5 text-center font-mono-data text-[var(--text-muted)] group-hover:bg-[var(--bg-elevated)]">
                      {index + 1}
                    </td>

                    <td className="sticky left-12 z-10 min-w-[165px] border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 group-hover:bg-[var(--bg-elevated)]">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[var(--text-primary)] whitespace-nowrap">
                            {member.ingame_name}
                          </span>
                          {(member.branch === 'nhanh_2' || (member.branch && showBranchBadge)) && (
                            <Badge
                              variant={member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                              className="text-[10px] px-1.5 py-0 shrink-0"
                            >
                              {member.branch === 'nhanh_2' ? 'N2' : 'N1'}
                            </Badge>
                          )}
                        </div>
                        {!activeInRoster && (
                          <Badge variant="neutral" className="w-fit text-[10px] px-1.5 py-0">
                            Đã rời clan
                          </Badge>
                        )}
                        {leavingEndOfMonth && (
                          <Badge variant="warning" className="w-fit text-[10px] px-1.5 py-0">
                            Rời cuối tháng
                          </Badge>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 font-mono-data text-[var(--text-muted)] whitespace-nowrap">
                      {member.game_id}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {safeFacebookUrl ? (
                        <a
                          href={safeFacebookUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--brand-cobalt-strong)] hover:underline cursor-pointer"
                        >
                          <span className="max-w-[120px] truncate">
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
                      <Badge variant={getRoleBadgeVariant(member.clan_role)}>
                        {member.clan_role}
                      </Badge>
                    </td>

                    {MONTHS.map((month) => {
                      const entry = row.monthlyEntries.get(month) ?? null;
                      const billable = isMemberBillableForMonth(member, year, month);
                      const isPaidFull = Boolean(entry && entry.amount >= monthlyFee);
                      const isUnderpaid = Boolean(entry && entry.amount < monthlyFee);

                      const statusText = entry
                        ? formatVnd(entry.amount)
                        : billable
                          ? 'Chưa đóng'
                          : 'Chưa tính phí';

                      return (
                        <td key={month} className="px-1.5 py-1.5 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectMonthCell(member, month, entry)}
                            aria-label={`Tháng ${month} - ${member.ingame_name}: ${statusText}`}
                            title={entry?.note ?? statusText}
                            className={cn(
                              'w-full rounded-md px-2 py-1.5 text-right font-mono-data text-xs transition-colors duration-150 cursor-pointer whitespace-nowrap',
                              isPaidFull &&
                                'bg-[var(--status-paid-bg)] font-semibold text-[var(--status-paid)] hover:opacity-85',
                              isUnderpaid &&
                                'bg-[var(--status-warning-bg)] font-semibold text-[var(--status-warning)] hover:opacity-85',
                              !entry &&
                                billable &&
                                'border border-dashed border-[var(--status-unpaid)]/35 bg-[var(--status-unpaid-bg)]/50 text-[var(--status-unpaid)] hover:bg-[var(--status-unpaid-bg)]',
                              !entry &&
                                !billable &&
                                'text-[var(--text-muted)]/60 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                            )}
                          >
                            {entry ? formatVnd(entry.amount) : billable ? '0 đ' : '—'}
                          </button>
                        </td>
                      );
                    })}

                    <td className="px-1.5 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectDonationFineCell(member, 'donation', row.donationEntries)
                        }
                        aria-label={`Ủng hộ - ${member.ingame_name}: ${formatVnd(row.donationTotal)}`}
                        className={cn(
                          'w-full rounded-md px-2 py-1.5 text-right font-mono-data text-xs transition-colors duration-150 cursor-pointer whitespace-nowrap',
                          row.donationTotal > 0
                            ? 'bg-[var(--status-paid-bg)] font-semibold text-[var(--status-paid)] hover:opacity-85'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {row.donationTotal > 0 ? formatVnd(row.donationTotal) : '—'}
                      </button>
                    </td>

                    <td className="px-1.5 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectDonationFineCell(member, 'fine', row.fineEntries)}
                        aria-label={`Tiền phạt - ${member.ingame_name}: ${formatVnd(row.fineTotal)}`}
                        className={cn(
                          'w-full rounded-md px-2 py-1.5 text-right font-mono-data text-xs transition-colors duration-150 cursor-pointer whitespace-nowrap',
                          row.fineTotal > 0
                            ? 'bg-[var(--status-warning-bg)] font-semibold text-[var(--status-warning)] hover:opacity-85'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {row.fineTotal > 0 ? formatVnd(row.fineTotal) : '—'}
                      </button>
                    </td>

                    <td className="border-l border-[var(--border-subtle)] px-3 py-2.5 text-right font-mono-data font-semibold text-[var(--text-primary)] whitespace-nowrap">
                      {formatVnd(row.rowTotal)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          <tfoot>
            <tr className="border-t-2 border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-semibold text-[var(--text-primary)]">
              <td
                colSpan={2}
                className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3 text-left"
              >
                TỔNG CỘNG {isFiltered ? '(đang lọc)' : ''}
              </td>
              <td colSpan={3} className="px-3 py-3 text-xs font-normal text-[var(--text-muted)]">
                {rows.length} thành viên
              </td>
              {monthTotals.map((total, idx) => (
                <td
                  key={idx + 1}
                  className="px-2 py-3 text-right font-mono-data text-xs whitespace-nowrap"
                >
                  {formatVnd(total)}
                </td>
              ))}
              <td className="px-3 py-3 text-right font-mono-data text-xs text-[var(--status-paid)] whitespace-nowrap">
                {formatVnd(totalDonation)}
              </td>
              <td className="px-3 py-3 text-right font-mono-data text-xs text-[var(--status-warning)] whitespace-nowrap">
                {formatVnd(totalFine)}
              </td>
              <td className="border-l border-[var(--border-subtle)] px-3 py-3 text-right font-mono-data text-sm text-[var(--brand-amber-strong)] whitespace-nowrap">
                {formatVnd(grandTotal)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
