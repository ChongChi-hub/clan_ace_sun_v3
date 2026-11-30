import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Info } from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/Dialog';
import { Input } from '../../components/ui/Input';
import { formatVnd } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { FundEntry, Member } from '../../types/database';
import { getLocalIsoDate, parseIsoYearMonth } from './MemberFormModal';

export interface LeaveClanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member | null;
  monthlyEntries: FundEntry[];
  loadedEntriesYear: number;
  monthlyFundAmount: number;
  onSuccess: (updatedMember: Member) => void;
}

/**
 * Soft-leave confirmation modal calling `supabase.rpc('soft_leave_member', ...)`.
 * Explains whether the member will archive immediately (unpaid) or stay through month-end (paid).
 */
export function LeaveClanModal({
  open,
  onOpenChange,
  member,
  monthlyEntries,
  loadedEntriesYear,
  monthlyFundAmount,
  onSuccess,
}: LeaveClanModalProps) {
  const [leftAt, setLeftAt] = useState(getLocalIsoDate);
  const [crossYearPaidAmount, setCrossYearPaidAmount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setLeftAt(getLocalIsoDate());
      setError(null);
      setCrossYearPaidAmount(null);
    }
  }, [open, member?.id]);

  const { year: leaveYear, month: leaveMonth } = parseIsoYearMonth(leftAt);

  // If the user picks a leave date in a different year than preloaded monthlyEntries, look it up cleanly.
  useEffect(() => {
    if (!open || !member || leaveYear === loadedEntriesYear) {
      setCrossYearPaidAmount(null);
      return;
    }

    let cancelled = false;
    void supabase
      .from('fund_entries')
      .select('amount')
      .eq('member_id', member.id)
      .eq('year', leaveYear)
      .eq('month', leaveMonth)
      .eq('entry_type', 'monthly')
      .then((res) => {
        if (cancelled) return;
        const rows = Array.isArray(res.data) ? (res.data as Array<{ amount: number }>) : [];
        const total = rows.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        setCrossYearPaidAmount(total);
      });

    return () => {
      cancelled = true;
    };
  }, [open, member, leaveYear, leaveMonth, loadedEntriesYear]);

  if (!member) {
    return null;
  }

  const preloadedPaid = monthlyEntries
    .filter(
      (entry) =>
        entry.member_id === member.id &&
        entry.entry_type === 'monthly' &&
        entry.year === leaveYear &&
        entry.month === leaveMonth
    )
    .reduce((sum, entry) => sum + entry.amount, 0);

  const paidAmount = leaveYear === loadedEntriesYear ? preloadedPaid : (crossYearPaidAmount ?? 0);
  const hasPaidMonth = paidAmount >= monthlyFundAmount;

  const handleConfirm = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(leftAt.trim())) {
      setError('Vui lòng chọn ngày rời clan hợp lệ.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('soft_leave_member', {
        p_member_id: member.id,
        p_left_at: leftAt.trim(),
      });

      if (rpcError) {
        throw new Error(rpcError.message || 'Không thể thực hiện báo rời clan.');
      }

      if (!data) {
        throw new Error('Không nhận được dữ liệu thành viên sau khi cập nhật.');
      }

      onSuccess(data as Member);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thực hiện báo rời clan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Báo rời Clan (Xoá mềm)</DialogTitle>
          <DialogDescription>
            Thao tác này bảo toàn toàn bộ lịch sử thu quỹ và Đua Top TTV của thành viên.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="mt-4 flex flex-col gap-4" noValidate>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-3">
            <div className="min-w-0">
              <p className="font-semibold text-sm text-[var(--text-primary)] truncate">
                {member.ingame_name}
              </p>
              <p className="text-xs font-mono-data text-[var(--text-muted)]">
                ID: {member.game_id}
              </p>
            </div>
            <Badge variant="neutral">{member.clan_role}</Badge>
          </div>

          <Input
            label="Ngày rời clan"
            type="date"
            value={leftAt}
            onChange={(e) => setLeftAt(e.target.value)}
            className="font-mono-data"
            required
          />

          {hasPaidMonth ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-[var(--status-warning)]">
                  Đã đóng đủ quỹ tháng {leaveMonth}/{leaveYear} ({formatVnd(paidAmount)}) — Rời cuối tháng
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  Thành viên sẽ tiếp tục hiển thị ở tab <strong>Đang hoạt động</strong> kèm nhãn{' '}
                  <strong>Rời cuối tháng</strong> cho đến hết ngày cuối tháng {leaveMonth}/{leaveYear}, sau đó tự động
                  chuyển sang <strong>Đã rời clan</strong> ở tháng kế tiếp mà không làm giảm tổng quỹ đã thu.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--brand-cobalt)]/40 bg-[var(--brand-cobalt)]/10 p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
              <Info
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-cobalt-strong)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-[var(--brand-cobalt-strong)]">
                  Chưa đóng đủ quỹ tháng {leaveMonth}/{leaveYear} ({formatVnd(paidAmount)} /{' '}
                  {formatVnd(monthlyFundAmount)}) — Chuyển lưu trữ ngay
                </p>
                <p className="mt-1 text-[var(--text-muted)]">
                  Thành viên sẽ chuyển ngay sang tab <strong>Đã rời clan</strong> và không còn bị tính nợ quỹ từ
                  tháng {leaveMonth}/{leaveYear} trở đi. Toàn bộ lịch sử các tháng trước vẫn được giữ nguyên.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
            >
              {error}
            </div>
          )}

          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Huỷ
            </Button>
            <Button type="submit" variant="danger" loading={submitting}>
              Xác nhận rời clan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
