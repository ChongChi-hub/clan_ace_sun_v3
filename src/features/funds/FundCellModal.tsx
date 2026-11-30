import { useEffect, useState, type FormEvent } from 'react';
import { Check, Lock, Trash2, Zap } from 'lucide-react';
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
import type { FundEntry, Member } from '../../types/database';

export interface FundCellModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member | null;
  year: number;
  month: number;
  entry: FundEntry | null;
  monthlyFee: number;
  canCreate: boolean;
  canEditDelete: boolean;
  onInsert: (amount: number, note: string | null) => Promise<void>;
  onUpdate: (entryId: string, amount: number, note: string | null) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
}

/**
 * Quick-entry modal for a single member's monthly dues cell.
 * Enforces split RLS permissions: INSERT requires `can_create_fund`, UPDATE/DELETE require `can_edit_delete_fund`.
 */
export function FundCellModal({
  open,
  onOpenChange,
  member,
  year,
  month,
  entry,
  monthlyFee,
  canCreate,
  canEditDelete,
  onInsert,
  onUpdate,
  onDelete,
}: FundCellModalProps) {
  const isExisting = Boolean(entry);
  const canSubmit = isExisting ? canEditDelete : canCreate;

  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setAmountInput(entry ? String(entry.amount) : '');
    setNoteInput(entry?.note ?? '');
    setFormError(null);
    setSubmitting(false);
  }, [open, entry, member?.id, month, year]);

  if (!member) {
    return null;
  }

  const handleQuickFill = () => {
    if (!canSubmit) return;
    setAmountInput(String(monthlyFee));
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;

    const parsed = Number(amountInput.replace(/[^\d.-]/g, ''));
    const roundedAmount = Math.round(parsed);
    if (!amountInput.trim() || !Number.isFinite(parsed) || roundedAmount <= 0) {
      setFormError(
        isExisting
          ? 'Số tiền phải lớn hơn 0 đ. Hãy bấm "Xoá ô quỹ" nếu muốn xoá bản ghi.'
          : 'Vui lòng nhập số tiền hợp lệ lớn hơn 0 đ.'
      );
      return;
    }

    const trimmedNote = noteInput.trim() ? noteInput.trim() : null;
    setSubmitting(true);
    setFormError(null);

    try {
      if (entry) {
        await onUpdate(entry.id, roundedAmount, trimmedNote);
      } else {
        await onInsert(roundedAmount, trimmedNote);
      }
      onOpenChange(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể lưu ô quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!entry || !canEditDelete || submitting) return;
    setSubmitting(true);
    setFormError(null);

    try {
      await onDelete(entry.id);
      onOpenChange(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể xoá ô quỹ.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            Quỹ Tháng {month}/{year} — {member.ingame_name}
          </DialogTitle>
          <DialogDescription>
            ID Game: <span className="font-mono-data">{member.game_id}</span> • Mức chuẩn:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {formatVnd(monthlyFee)}
            </span>
          </DialogDescription>
        </DialogHeader>

        {!canSubmit && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-lg border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              {isExisting
                ? 'Ô quỹ đã có dữ liệu. Bạn không có quyền sửa hoặc xoá ô quỹ đã nhập (chỉ xem).'
                : 'Bạn không có quyền điền quỹ mới (chỉ xem).'}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">Điền nhanh</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!canSubmit || submitting}
                onClick={handleQuickFill}
              >
                <Zap className="h-3.5 w-3.5 text-[var(--brand-amber)]" aria-hidden="true" />
                <span className="font-mono-data">{formatVnd(monthlyFee)}</span>
              </Button>
            </div>

            <Input
              label="Số tiền (VNĐ)"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder={String(monthlyFee)}
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (formError) setFormError(null);
              }}
              disabled={!canSubmit || submitting}
              error={formError ?? undefined}
              className="font-mono-data"
            />
          </div>

          <Input
            label="Ghi chú (tuỳ chọn)"
            type="text"
            placeholder="VD: CK Momo, Đóng bù..."
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            disabled={!canSubmit || submitting}
          />

          <DialogFooter className="sm:justify-between">
            {isExisting ? (
              <Button
                type="button"
                variant="danger"
                disabled={!canEditDelete || submitting}
                loading={submitting}
                onClick={() => void handleDelete()}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Xoá ô quỹ</span>
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Đóng
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={!canSubmit || submitting}
                loading={submitting}
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>{isExisting ? 'Lưu thay đổi' : 'Lưu thu quỹ'}</span>
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
