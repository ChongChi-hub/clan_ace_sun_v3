import { useEffect, useState, type FormEvent } from 'react';
import { Check, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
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
import type { EntryType, FundEntry, Member } from '../../types/database';

export interface DonationFineModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: Member | null;
  year: number;
  entryType: Extract<EntryType, 'donation' | 'fine'>;
  entries: FundEntry[];
  canCreate: boolean;
  canEditDelete: boolean;
  onInsert: (amount: number, note: string | null) => Promise<void>;
  onUpdate: (entryId: string, amount: number, note: string | null) => Promise<void>;
  onDelete: (entryId: string) => Promise<void>;
}

/**
 * Detail & entry modal for per-member Donations (`Ủng hộ`) or Fines (`Tiền phạt`) in a given year.
 * Enforces split RLS permissions between adding new rows (`can_create_fund`) and editing/deleting (`can_edit_delete_fund`).
 */
export function DonationFineModal({
  open,
  onOpenChange,
  member,
  year,
  entryType,
  entries,
  canCreate,
  canEditDelete,
  onInsert,
  onUpdate,
  onDelete,
}: DonationFineModalProps) {
  const [newAmount, setNewAmount] = useState('');
  const [newNote, setNewNote] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editNote, setEditNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNewAmount('');
    setNewNote('');
    setEditingId(null);
    setEditAmount('');
    setEditNote('');
    setFormError(null);
    setSubmitting(false);
  }, [open, member?.id, entryType, year]);

  if (!member) {
    return null;
  }

  const label = entryType === 'donation' ? 'Ủng hộ Clan' : 'Tiền phạt';
  const total = entries.reduce((sum, item) => sum + item.amount, 0);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreate || submitting) return;

    const parsed = Number(newAmount.replace(/[^\d.-]/g, ''));
    const roundedAmount = Math.round(parsed);
    if (!newAmount.trim() || !Number.isFinite(parsed) || roundedAmount <= 0) {
      setFormError('Vui lòng nhập số tiền lớn hơn 0 đ.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await onInsert(roundedAmount, newNote.trim() ? newNote.trim() : null);
      setNewAmount('');
      setNewNote('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể thêm giao dịch.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (item: FundEntry) => {
    if (!canEditDelete) return;
    setEditingId(item.id);
    setEditAmount(String(item.amount));
    setEditNote(item.note ?? '');
    setFormError(null);
  };

  const handleSaveEdit = async (entryId: string) => {
    if (!canEditDelete || submitting) return;
    const parsed = Number(editAmount.replace(/[^\d.-]/g, ''));
    const roundedAmount = Math.round(parsed);
    if (!editAmount.trim() || !Number.isFinite(parsed) || roundedAmount <= 0) {
      setFormError('Số tiền sửa phải lớn hơn 0 đ.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      await onUpdate(entryId, roundedAmount, editNote.trim() ? editNote.trim() : null);
      setEditingId(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể cập nhật giao dịch.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    if (!canEditDelete || submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      await onDelete(entryId);
      if (editingId === entryId) {
        setEditingId(null);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể xoá giao dịch.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {label} năm {year} — {member.ingame_name}
          </DialogTitle>
          <DialogDescription>
            Tổng cộng:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {formatVnd(total)}
            </span>{' '}
            ({entries.length} giao dịch)
          </DialogDescription>
        </DialogHeader>

        {formError && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-[var(--status-unpaid)]/30 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
          >
            {formError}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2 max-h-60 overflow-y-auto">
          {entries.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
              Chưa có khoản {label.toLowerCase()} nào trong năm {year}.
            </p>
          ) : (
            entries.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <Input
                        label="Số tiền"
                        type="number"
                        min={1}
                        step={1}
                        value={editAmount}
                        onChange={(e) => setEditAmount(e.target.value)}
                        className="h-9 font-mono-data"
                        containerClassName="sm:w-36"
                      />
                      <Input
                        label="Ghi chú"
                        type="text"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                        className="h-9"
                        containerClassName="flex-1"
                      />
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          aria-label="Lưu sửa giao dịch"
                          disabled={submitting}
                          onClick={() => void handleSaveEdit(item.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Huỷ sửa"
                          disabled={submitting}
                          onClick={() => setEditingId(null)}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge variant={entryType === 'donation' ? 'success' : 'warning'}>
                            <span className="font-mono-data">{formatVnd(item.amount)}</span>
                          </Badge>
                          <span className="text-xs text-[var(--text-muted)] font-mono-data">
                            {item.created_at.slice(0, 10)}
                          </span>
                        </div>
                        {item.note && (
                          <p className="mt-1 text-xs text-[var(--text-primary)] break-words">
                            {item.note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Sửa giao dịch"
                          disabled={!canEditDelete || submitting}
                          onClick={() => startEdit(item)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          aria-label="Xoá giao dịch"
                          disabled={!canEditDelete || submitting}
                          onClick={() => void handleDelete(item.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
          {canCreate ? (
            <form onSubmit={handleAdd} noValidate className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Thêm khoản {label.toLowerCase()} mới
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Số tiền (VNĐ)"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  placeholder="100000"
                  value={newAmount}
                  onChange={(e) => setNewAmount(e.target.value)}
                  disabled={submitting}
                  className="font-mono-data"
                />
                <Input
                  label="Ghi chú"
                  type="text"
                  placeholder={entryType === 'donation' ? 'VD: Ủng hộ giải clan' : 'VD: Trễ giờ war'}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  disabled={submitting}
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="sm" loading={submitting}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Thêm {label.toLowerCase()}</span>
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Bạn không có quyền thêm khoản thu quỹ mới (chỉ xem).</span>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
