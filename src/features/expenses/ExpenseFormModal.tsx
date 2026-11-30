import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, ImagePlus, Trash2 } from 'lucide-react';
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
import { Select } from '../../components/ui/Select';
import type { Expense, ExpenseCategory } from '../../types/database';
import {
  EXPENSE_CATEGORIES,
  getDefaultSpentAtForYear,
  isExpenseCategory,
  parseExpenseDate,
} from './expense-constants';

export interface ExpenseFormSubmitPayload {
  title: string;
  category: ExpenseCategory;
  amount: number;
  spentAt: string;
  year: number;
  month: number;
  note: string | null;
  billFile: File | null;
  removeExistingBill: boolean;
}

export interface ExpenseFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  expense: Expense | null;
  onSave: (payload: ExpenseFormSubmitPayload) => Promise<void>;
}

interface FormErrors {
  title?: string;
  category?: string;
  amount?: string;
  spentAt?: string;
  bill?: string;
  submit?: string;
}

/**
 * Create / Edit modal for Clan expenses with client validation and image-only bill upload guard.
 */
export function ExpenseFormModal({
  open,
  onOpenChange,
  year,
  expense,
  onSave,
}: ExpenseFormModalProps) {
  const isEditing = Boolean(expense);
  const fileInputId = useId();
  const billErrorId = `${fileInputId}-error`;

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('Giải đấu');
  const [amountInput, setAmountInput] = useState('');
  const [spentAt, setSpentAt] = useState('');
  const [note, setNote] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [removeExistingBill, setRemoveExistingBill] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (expense) {
      setTitle(expense.title);
      setCategory(expense.category);
      setAmountInput(String(expense.amount));
      setSpentAt(expense.spent_at);
      setNote(expense.note ?? '');
    } else {
      setTitle('');
      setCategory('Giải đấu');
      setAmountInput('');
      setSpentAt(getDefaultSpentAtForYear(year));
      setNote('');
    }
    setBillFile(null);
    setRemoveExistingBill(false);
    setErrors({});
    setSubmitting(false);
  }, [open, expense, year]);

  const handleBillFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null;
    if (!selected) {
      setBillFile(null);
      setErrors((prev) => ({ ...prev, bill: undefined }));
      return;
    }

    if (!selected.type || !selected.type.startsWith('image/')) {
      setBillFile(null);
      e.target.value = '';
      setErrors((prev) => ({
        ...prev,
        bill: 'Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WEBP...). Tệp bạn chọn không phải ảnh.',
      }));
      return;
    }

    setBillFile(selected);
    setRemoveExistingBill(false);
    setErrors((prev) => ({ ...prev, bill: undefined }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      nextErrors.title = 'Vui lòng nhập tên khoản chi.';
    }

    if (!isExpenseCategory(category)) {
      nextErrors.category = 'Vui lòng chọn hạng mục chi.';
    }

    const parsedAmount = Number(amountInput.replace(/[^\d.-]/g, ''));
    const roundedAmount = Math.round(parsedAmount);
    if (!amountInput.trim() || !Number.isFinite(parsedAmount) || roundedAmount <= 0) {
      nextErrors.amount = 'Số tiền phải lớn hơn 0 đ.';
    }

    const trimmedSpentAt = spentAt.trim();
    const parsedDate = trimmedSpentAt ? parseExpenseDate(trimmedSpentAt) : null;
    if (!trimmedSpentAt) {
      nextErrors.spentAt = 'Vui lòng chọn ngày chi.';
    } else if (!parsedDate) {
      nextErrors.spentAt = 'Ngày chi không hợp lệ (định dạng YYYY-MM-DD).';
    }

    if (billFile && errors.bill) {
      nextErrors.bill = errors.bill;
    }

    if (
      nextErrors.title ||
      nextErrors.category ||
      nextErrors.amount ||
      nextErrors.spentAt ||
      nextErrors.bill
    ) {
      setErrors(nextErrors);
      return;
    }

    if (!isExpenseCategory(category) || !parsedDate) {
      return;
    }

    setSubmitting(true);
    setErrors({});

    try {
      await onSave({
        title: trimmedTitle,
        category,
        amount: roundedAmount,
        spentAt: trimmedSpentAt,
        year: parsedDate.year,
        month: parsedDate.month,
        note: note.trim() ? note.trim() : null,
        billFile,
        removeExistingBill,
      });
      onOpenChange(false);
    } catch (err) {
      setErrors({
        submit: err instanceof Error ? err.message : 'Không thể lưu khoản chi.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const hasExistingBill = Boolean(expense?.bill_image_path) && !removeExistingBill && !billFile;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Sửa khoản chi' : 'Thêm khoản chi mới'}</DialogTitle>
          <DialogDescription>
            Tháng ghi nhận sẽ được tính tự động từ ngày chi. Ảnh hoá đơn sẽ được nén WebP tối đa
            1280px trước khi lưu.
          </DialogDescription>
        </DialogHeader>

        {errors.submit && (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-3 py-2 text-xs font-medium text-[var(--status-unpaid)]"
          >
            {errors.submit}
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate className="mt-4 flex flex-col gap-3.5">
          <Input
            label="Tên khoản chi"
            type="text"
            placeholder="VD: Thưởng Đua Top TTV tháng 3"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            disabled={submitting}
            error={errors.title}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Hạng mục"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
              }}
              disabled={submitting}
              error={errors.category}
            >
              <option value="">-- Chọn hạng mục --</option>
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>

            <Input
              label="Số tiền (VNĐ)"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="200000"
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
              }}
              disabled={submitting}
              error={errors.amount}
              className="font-mono-data"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Ngày chi"
              type="date"
              value={spentAt}
              onChange={(e) => {
                setSpentAt(e.target.value);
                if (errors.spentAt) setErrors((prev) => ({ ...prev, spentAt: undefined }));
              }}
              disabled={submitting}
              error={errors.spentAt}
              className="font-mono-data"
            />

            <Input
              label="Ghi chú (tuỳ chọn)"
              type="text"
              placeholder="VD: CK cho Top 1 TTV"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={fileInputId} className="text-sm font-medium text-[var(--text-primary)]">
              Ảnh hoá đơn / Bill (tuỳ chọn)
            </label>

            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
                  <ImagePlus className="h-4 w-4 shrink-0 text-[var(--brand-amber)]" aria-hidden="true" />
                  <span className="truncate">
                    {billFile
                      ? `${billFile.name} (${Math.max(1, Math.round(billFile.size / 1024))} KB)`
                      : hasExistingBill
                        ? 'Đã có ảnh hoá đơn hiện tại (chọn ảnh mới để thay thế)'
                        : removeExistingBill
                          ? 'Ảnh hoá đơn hiện tại sẽ bị gỡ khi lưu'
                          : 'Chọn ảnh PNG, JPG hoặc WEBP'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    id={fileInputId}
                    type="file"
                    accept="image/*"
                    aria-invalid={errors.bill ? true : undefined}
                    aria-describedby={errors.bill ? billErrorId : undefined}
                    disabled={submitting}
                    onChange={handleBillFileChange}
                    className="block w-full max-w-[210px] text-xs text-[var(--text-muted)] file:mr-2 file:cursor-pointer file:rounded-md file:border file:border-[var(--border-subtle)] file:bg-[var(--bg-elevated)] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--bg-surface)]"
                  />
                </div>
              </div>

              {hasExistingBill && (
                <div className="mt-2 flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={submitting}
                    onClick={() => setRemoveExistingBill(true)}
                    className="h-7 text-xs text-[var(--status-unpaid)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gỡ ảnh bill hiện tại</span>
                  </Button>
                </div>
              )}
            </div>

            {errors.bill && (
              <p id={billErrorId} role="alert" className="text-xs font-medium text-[var(--status-unpaid)]">
                {errors.bill}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Huỷ
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{isEditing ? 'Lưu thay đổi' : 'Lưu khoản chi'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
