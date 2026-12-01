import { useState, type KeyboardEvent } from 'react';
import { Trophy } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { isMemberInActiveRoster } from '../../lib/clan-rules';
import { cn } from '../../lib/cn';
import type { Member } from '../../types/database';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export interface TtvMatrixRow {
  member: Member;
  monthCounts: Map<number, number>;
  yearTotal: number;
}

export interface TtvMatrixTableProps {
  year: number;
  rows: TtvMatrixRow[];
  refDate: Date;
  activeMonth?: number | null;
  canManageTtv: boolean;
  canEditMember?: (member: Member) => boolean;
  savingCellKeys: Set<string>;
  isFiltered: boolean;
  onAdjustScore: (member: Member, month: number, delta: 1 | -1) => void;
  onSetScore: (member: Member, month: number, nextCount: number) => Promise<void>;
}

/**
 * 12-month Đua Top TTV Matrix (`T1..T12` + `Tổng Năm`) sorted by the active month or yearly total.
 * Renders `+1`, `-1` (disabled at `0`), and direct integer edit controls gated by `can_manage_ttv`.
 */
export function TtvMatrixTable({
  year,
  rows,
  refDate,
  activeMonth = null,
  canManageTtv,
  canEditMember,
  savingCellKeys,
  isFiltered,
  onAdjustScore,
  onSetScore,
}: TtvMatrixTableProps) {
  const [editingCell, setEditingCell] = useState<{
    memberId: string;
    month: number;
    draft: string;
  } | null>(null);

  const monthTotals = new Array<number>(12).fill(0);
  let grandTotal = 0;

  for (const row of rows) {
    for (let i = 0; i < 12; i += 1) {
      monthTotals[i] += row.monthCounts.get(i + 1) ?? 0;
    }
    grandTotal += row.yearTotal;
  }

  const commitInlineEdit = async (member: Member, month: number, currentCount: number) => {
    if (!editingCell || editingCell.memberId !== member.id || editingCell.month !== month) {
      return;
    }
    const raw = editingCell.draft.trim();
    setEditingCell(null);
    if (raw === '') {
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed === currentCount) {
      return;
    }
    await onSetScore(member, month, parsed);
  };

  const handleEditKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    member: Member,
    month: number,
    currentCount: number
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void commitInlineEdit(member, month, currentCount);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingCell(null);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--card-shadow)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
              <th
                scope="col"
                className="sticky left-0 z-20 w-12 min-w-[3rem] bg-[var(--bg-elevated)] px-3 py-3 text-center font-semibold"
              >
                Hạng
              </th>
              <th
                scope="col"
                className="sticky left-12 z-20 min-w-[175px] border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3 font-semibold"
              >
                Thành viên
              </th>
              {MONTHS.map((m) => (
                <th
                  key={m}
                  scope="col"
                  className={cn(
                    'min-w-[104px] px-2 py-3 text-center font-mono-data font-semibold',
                    activeMonth === m && 'bg-[var(--brand-amber)]/15 text-[var(--brand-amber)]'
                  )}
                >
                  T{m}
                </th>
              ))}
              <th
                scope="col"
                className="min-w-[108px] border-l border-[var(--border-subtle)] px-3 py-3 text-right font-semibold text-[var(--brand-amber)]"
              >
                Tổng Năm
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--border-subtle)]">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={15}
                  className="px-4 py-12 text-center text-sm text-[var(--text-muted)]"
                >
                  <div className="flex flex-col items-center gap-2">
                    <Trophy className="h-6 w-6 opacity-50" aria-hidden="true" />
                    <span>
                      {isFiltered
                        ? 'Không tìm thấy thành viên nào khớp từ khoá tìm kiếm.'
                        : `Chưa có dữ liệu Đua Top TTV cho năm ${year}.`}
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              rows.map((row, index) => {
                const { member, monthCounts, yearTotal } = row;
                const activeInRoster = isMemberInActiveRoster(member, refDate);
                const leavingEndOfMonth = !member.is_active && activeInRoster;
                const canEditRow = canManageTtv && (canEditMember ? canEditMember(member) : true);

                return (
                  <tr
                    key={member.id}
                    className="group transition-colors duration-150 hover:bg-[var(--table-row-hover)]"
                  >
                    <td className="sticky left-0 z-10 w-12 min-w-[3rem] bg-[var(--bg-surface)] px-3 py-2.5 text-center font-mono-data font-semibold text-[var(--text-muted)] group-hover:bg-[var(--bg-elevated)]">
                      {index + 1}
                    </td>

                    <td className="sticky left-12 z-10 min-w-[175px] border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 group-hover:bg-[var(--bg-elevated)]">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-primary)] whitespace-nowrap">
                            {member.ingame_name}
                          </span>
                          {member.branch && (
                            <Badge
                              variant={member.branch === 'nhanh_2' ? 'cobalt' : 'neutral'}
                              className="text-[10px] px-1.5 py-0"
                            >
                              {member.branch === 'nhanh_2' ? 'N2' : 'N1'}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-mono-data text-[var(--text-muted)]">
                            {member.game_id}
                          </span>
                          {!activeInRoster && (
                            <Badge variant="neutral" className="text-[10px] px-1.5 py-0">
                              Đã rời clan
                            </Badge>
                          )}
                          {leavingEndOfMonth && (
                            <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                              Rời cuối tháng
                            </Badge>
                          )}
                        </div>
                      </div>
                    </td>

                    {MONTHS.map((m) => {
                      const count = monthCounts.get(m) ?? 0;
                      const cellKey = `${member.id}:${m}`;
                      const isSaving = savingCellKeys.has(cellKey);
                      const isEditingCell =
                        editingCell?.memberId === member.id && editingCell?.month === m;

                      return (
                        <td
                          key={m}
                          className={cn(
                            'px-1.5 py-2 text-center whitespace-nowrap',
                            activeMonth === m && 'bg-[var(--brand-amber)]/[0.04]'
                          )}
                        >
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              aria-label={`Giảm -1 TTV tháng ${m} cho ${member.ingame_name}`}
                              disabled={!canEditRow || count <= 0 || isSaving}
                              onClick={() => onAdjustScore(member, m, -1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-mono-data text-[var(--text-muted)] transition-colors hover:border-[var(--status-unpaid)]/50 hover:text-[var(--status-unpaid)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              -1
                            </button>

                            {isEditingCell ? (
                              <input
                                type="number"
                                min={0}
                                step={1}
                                autoFocus
                                aria-label={`Nhập điểm TTV tháng ${m} cho ${member.ingame_name}`}
                                value={editingCell.draft}
                                onChange={(e) =>
                                  setEditingCell({
                                    memberId: member.id,
                                    month: m,
                                    draft: e.target.value,
                                  })
                                }
                                onBlur={() => void commitInlineEdit(member, m, count)}
                                onKeyDown={(e) => handleEditKeyDown(e, member, m, count)}
                                className="h-6 w-11 rounded border border-[var(--input-focus-border)] bg-[var(--input-bg)] px-1 text-center text-xs font-mono-data text-[var(--text-primary)]"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canEditRow || isSaving}
                                aria-label={`Sửa trực tiếp TTV tháng ${m} cho ${member.ingame_name}`}
                                title={
                                  canEditRow
                                    ? 'Nhấn để nhập số trực tiếp'
                                    : undefined
                                }
                                onClick={() =>
                                  setEditingCell({
                                    memberId: member.id,
                                    month: m,
                                    draft: String(count),
                                  })
                                }
                                className={cn(
                                  'inline-flex h-6 min-w-[2rem] items-center justify-center rounded px-1.5 text-xs font-mono-data transition-colors',
                                  count > 0
                                    ? 'font-bold text-[var(--text-primary)] bg-[var(--brand-amber)]/10'
                                    : 'text-[var(--text-muted)]',
                                  canEditRow
                                    ? 'hover:bg-[var(--bg-elevated)] cursor-pointer'
                                    : 'cursor-default'
                                )}
                              >
                                {count}
                              </button>
                            )}

                            <button
                              type="button"
                              aria-label={`Tăng +1 TTV tháng ${m} cho ${member.ingame_name}`}
                              disabled={!canEditRow || isSaving}
                              onClick={() => onAdjustScore(member, m, 1)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] font-mono-data text-[var(--text-primary)] transition-colors hover:border-[var(--brand-amber)]/60 hover:text-[var(--brand-amber)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              +1
                            </button>
                          </div>
                        </td>
                      );
                    })}

                    <td className="border-l border-[var(--border-subtle)] px-3 py-2.5 text-right font-mono-data font-bold text-[var(--brand-amber)] whitespace-nowrap">
                      {yearTotal}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-semibold">
                <td
                  colSpan={2}
                  className="sticky left-0 z-10 border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-3 text-xs uppercase tracking-wider text-[var(--text-primary)]"
                >
                  Tổng cộng ({rows.length} TV)
                </td>
                {monthTotals.map((total, idx) => (
                  <td
                    key={idx + 1}
                    className={cn(
                      'px-2 py-3 text-center font-mono-data text-[var(--text-primary)]',
                      activeMonth === idx + 1 &&
                        'bg-[var(--brand-amber)]/15 font-bold text-[var(--brand-amber)]'
                    )}
                  >
                    {total}
                  </td>
                ))}
                <td className="border-l border-[var(--border-subtle)] px-3 py-3 text-right font-mono-data font-bold text-[var(--brand-amber)]">
                  {grandTotal}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
