import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import {
  FileImage,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppShell } from '../../components/layout/AppShell';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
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
import { useToast } from '../../components/ui/Toast';
import { formatVnd } from '../../lib/format';
import { compressBillImage } from '../../lib/image-compress';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { Expense, ExpenseCategory } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../auth/permissions';
import { BillLightboxModal } from './BillLightboxModal';
import { ExpenseCategoryChart } from './ExpenseCategoryChart';
import { ExpenseFormModal, type ExpenseFormSubmitPayload } from './ExpenseFormModal';
import { CATEGORY_STYLE_MAP, EXPENSE_CATEGORIES } from './expense-constants';

const MAX_BILL_BYTES = 5 * 1024 * 1024;

function generateBillFileId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function fetchYearExpenses(year: number): Promise<Expense[]> {
  return fetchAllPages<Expense>(
    (from, to) =>
      supabase
        .from('expenses')
        .select('*')
        .eq('year', year)
        .order('spent_at', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    'Không thể tải danh sách chi quỹ.'
  );
}

async function bestEffortRemoveBill(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    await supabase.storage.from('expense-bills').remove([path]);
  } catch {
    // Best-effort Storage cleanup; DB record state remains authoritative.
  }
}

const BILL_EXT_BY_MIME: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

async function uploadCompressedBill(file: File, year: number): Promise<string> {
  const blob = await compressBillImage(file, { maxWidth: 1280, quality: 0.8 });
  if (blob.size > MAX_BILL_BYTES) {
    throw new Error('Ảnh hoá đơn sau khi nén vẫn vượt quá giới hạn 5 MB.');
  }

  const contentType = blob.type || 'image/webp';
  const ext = BILL_EXT_BY_MIME[contentType] ?? 'webp';
  const path = `${year}/${generateBillFileId()}.${ext}`;

  const { error } = await supabase.storage
    .from('expense-bills')
    .upload(path, blob, { contentType, upsert: false });

  if (error) {
    throw new Error(error.message || 'Không thể tải ảnh hoá đơn lên kho lưu trữ.');
  }

  return path;
}

function sortExpensesDesc(items: Expense[]): Expense[] {
  return [...items].sort(
    (a, b) =>
      b.spent_at.localeCompare(a.spent_at) ||
      b.created_at.localeCompare(a.created_at) ||
      a.id.localeCompare(b.id)
  );
}

/**
 * Expenses Management & Bill Evidence page (`/expenses`).
 * Provides category breakdown chart + table, permission-gated CRUD, WebP bill compression, and signed-URL lightbox.
 */
export function ExpensesPage() {
  const { selectedYear } = useAppShell();
  const { profile } = useAuth();
  const { toast } = useToast();

  const canManageExpenses = hasPermission(profile, 'can_manage_expenses');

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [monthFilter, setMonthFilter] = useState<'all' | number>('all');

  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    expense: Expense | null;
  }>({ open: false, expense: null });

  const [lightboxExpense, setLightboxExpense] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [deletingSubmitting, setDeletingSubmitting] = useState(false);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadExpenses = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const data = await fetchYearExpenses(selectedYear);
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setExpenses(sortExpensesDesc(data));
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách chi quỹ.');
      setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    mountedRef.current = true;
    void loadExpenses();
    return () => {
      mountedRef.current = false;
    };
  }, [loadExpenses]);

  const handleSaveExpense = async (payload: ExpenseFormSubmitPayload) => {
    const editingTarget = formModalState.expense;
    let uploadedNewPath: string | null = null;

    if (payload.billFile) {
      uploadedNewPath = await uploadCompressedBill(payload.billFile, payload.year);
    }

    let dbSaved = false;
    try {
      if (editingTarget) {
        const oldPath = editingTarget.bill_image_path;
        const nextBillPath = uploadedNewPath ?? (payload.removeExistingBill ? null : oldPath);

        const { data, error: updateError } = await supabase
          .from('expenses')
          .update({
            year: payload.year,
            month: payload.month,
            title: payload.title,
            category: payload.category,
            amount: payload.amount,
            spent_at: payload.spentAt,
            note: payload.note,
            bill_image_path: nextBillPath,
          })
          .eq('id', editingTarget.id)
          .select()
          .single();

        if (updateError) {
          throw new Error(updateError.message || 'Không thể cập nhật khoản chi.');
        }

        dbSaved = true;

        if (oldPath && oldPath !== nextBillPath) {
          await bestEffortRemoveBill(oldPath);
        }

        const updated = data as Expense;
        setExpenses((prev) =>
          updated.year === selectedYear
            ? sortExpensesDesc(prev.map((item) => (item.id === updated.id ? updated : item)))
            : prev.filter((item) => item.id !== updated.id)
        );

        toast({
          variant: 'success',
          title: 'Đã cập nhật khoản chi',
          description: `${updated.title} — ${formatVnd(updated.amount)}`,
        });
        return;
      }

      const { data, error: insertError } = await supabase
        .from('expenses')
        .insert({
          year: payload.year,
          month: payload.month,
          title: payload.title,
          category: payload.category,
          amount: payload.amount,
          spent_at: payload.spentAt,
          note: payload.note,
          bill_image_path: uploadedNewPath,
          created_by: profile?.id ?? null,
        })
        .select()
        .single();

      if (insertError) {
        throw new Error(insertError.message || 'Không thể lưu khoản chi mới.');
      }

      dbSaved = true;

      const created = data as Expense;
      if (created.year === selectedYear) {
        setExpenses((prev) => sortExpensesDesc([created, ...prev]));
      }

      toast({
        variant: 'success',
        title: 'Đã thêm khoản chi',
        description: `${created.title} — ${formatVnd(created.amount)}`,
      });
    } catch (err) {
      if (uploadedNewPath && !dbSaved) {
        await bestEffortRemoveBill(uploadedNewPath);
      }
      throw err;
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingExpense || !canManageExpenses || deletingSubmitting) return;
    setDeletingSubmitting(true);

    try {
      const { error: deleteError } = await supabase
        .from('expenses')
        .delete()
        .eq('id', deletingExpense.id);

      if (deleteError) {
        throw new Error(deleteError.message || 'Không thể xoá khoản chi.');
      }

      if (deletingExpense.bill_image_path) {
        await bestEffortRemoveBill(deletingExpense.bill_image_path);
      }

      const removedTitle = deletingExpense.title;
      setExpenses((prev) => prev.filter((item) => item.id !== deletingExpense.id));
      setDeletingExpense(null);
      toast({
        variant: 'success',
        title: 'Đã xoá khoản chi',
        description: removedTitle,
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Xoá khoản chi thất bại',
        description: err instanceof Error ? err.message : 'Vui lòng thử lại.',
      });
    } finally {
      setDeletingSubmitting(false);
    }
  };

  const totalSpend = expenses.reduce((sum, item) => sum + item.amount, 0);
  const billCount = expenses.filter((item) => Boolean(item.bill_image_path)).length;

  const categoryTotals = new Map<ExpenseCategory, number>();
  for (const item of expenses) {
    categoryTotals.set(item.category, (categoryTotals.get(item.category) ?? 0) + item.amount);
  }
  const topCategoryEntry = Array.from(categoryTotals.entries()).sort((a, b) => b[1] - a[1])[0];

  const normalizedQuery = deferredSearch.trim().toLowerCase();
  const filteredExpenses = expenses.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }
    if (monthFilter !== 'all' && item.month !== monthFilter) {
      return false;
    }
    if (normalizedQuery) {
      const matchesTitle = item.title.toLowerCase().includes(normalizedQuery);
      const matchesNote = (item.note ?? '').toLowerCase().includes(normalizedQuery);
      if (!matchesTitle && !matchesNote) {
        return false;
      }
    }
    return true;
  });

  const filteredTotal = filteredExpenses.reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Chi quỹ &amp; Hoá đơn {selectedYear}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Theo dõi các khoản chi theo hạng mục và lưu trữ ảnh bill đối soát minh bạch.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadExpenses()}
            disabled={loading}
            aria-label="Tải lại danh sách chi quỹ"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          {canManageExpenses && (
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => setFormModalState({ open: true, expense: null })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm khoản chi</span>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <section aria-label="Tổng hợp chi quỹ" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Tổng chi năm {selectedYear}
            </p>
            <p className="mt-1 font-mono-data text-2xl font-bold text-[var(--status-unpaid)]">
              {formatVnd(totalSpend)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-[var(--text-muted)]">Số khoản chi &amp; Bill</p>
            <p className="mt-1 font-mono-data text-2xl font-bold text-[var(--text-primary)]">
              {expenses.length}
              <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                ({billCount} có bill)
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-[var(--text-muted)]">Hạng mục chi nhiều nhất</p>
            {topCategoryEntry ? (
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {topCategoryEntry[0]}
                </span>
                <span className="font-mono-data text-base font-bold text-[var(--brand-amber)]">
                  {formatVnd(topCategoryEntry[1])}
                </span>
              </div>
            ) : (
              <p className="mt-1 text-sm text-[var(--text-muted)]">Chưa có dữ liệu</p>
            )}
          </CardContent>
        </Card>
      </section>

      <ExpenseCategoryChart expenses={expenses} year={selectedYear} />

      {/* Toolbar: Search + Category + Month */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative sm:col-span-2 lg:col-span-6">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <Input
            aria-label="Tìm kiếm khoản chi"
            placeholder="Tìm tên khoản chi hoặc ghi chú..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="lg:col-span-3">
          <Select
            aria-label="Lọc theo hạng mục"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
          >
            <option value="all">Tất cả hạng mục</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>
        </div>

        <div className="lg:col-span-3">
          <Select
            aria-label="Lọc theo tháng"
            value={monthFilter === 'all' ? 'all' : String(monthFilter)}
            onChange={(e) =>
              setMonthFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
          >
            <option value="all">Tất cả các tháng</option>
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <option key={m} value={m}>
                Tháng {m}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-3 text-sm text-[var(--status-unpaid)]"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadExpenses()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading && expenses.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
          <span>Đang tải danh sách chi quỹ năm {selectedYear}...</span>
        </div>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table
              aria-label={`Danh sách khoản chi năm ${selectedYear}`}
              className="w-full border-collapse text-left text-sm"
            >
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 text-xs uppercase tracking-wide text-[var(--text-muted)]">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Ngày chi
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Khoản chi
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Hạng mục
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Số tiền
                  </th>
                  <th scope="col" className="px-4 py-3 text-center font-semibold">
                    Hoá đơn
                  </th>
                  {canManageExpenses && (
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Thao tác
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canManageExpenses ? 6 : 5}
                      className="px-4 py-10 text-center text-sm text-[var(--text-muted)]"
                    >
                      {expenses.length === 0
                        ? `Chưa có khoản chi nào trong năm ${selectedYear}.`
                        : 'Không tìm thấy khoản chi nào phù hợp bộ lọc.'}
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((item) => {
                    const style = CATEGORY_STYLE_MAP[item.category];
                    return (
                      <tr
                        key={item.id}
                        className="border-b border-[var(--border-subtle)]/70 transition-colors hover:bg-[var(--table-row-hover)] last:border-b-0"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono-data text-xs text-[var(--text-muted)]">
                          {item.spent_at}
                        </td>
                        <td className="px-4 py-3 min-w-[200px]">
                          <p className="font-medium text-[var(--text-primary)]">{item.title}</p>
                          {item.note && (
                            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{item.note}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge variant={style.badgeVariant}>{item.category}</Badge>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono-data font-semibold text-[var(--status-unpaid)]">
                          {formatVnd(item.amount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {item.bill_image_path ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              aria-label={`Xem bill ${item.title}`}
                              onClick={() => setLightboxExpense(item)}
                            >
                              <FileImage className="h-3.5 w-3.5 text-[var(--brand-amber)]" aria-hidden="true" />
                              <span>Xem bill</span>
                            </Button>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">Không có</span>
                          )}
                        </td>
                        {canManageExpenses && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Sửa ${item.title}`}
                                onClick={() => setFormModalState({ open: true, expense: item })}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Sửa</span>
                              </Button>
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                aria-label={`Xoá ${item.title}`}
                                onClick={() => setDeletingExpense(item)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Xoá</span>
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredExpenses.length > 0 && (
                <tfoot>
                  <tr className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 font-semibold">
                    <td colSpan={3} className="px-4 py-3 text-xs uppercase tracking-wide text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Receipt className="h-3.5 w-3.5 text-[var(--brand-amber)]" aria-hidden="true" />
                        Tổng hiển thị ({filteredExpenses.length} khoản)
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-mono-data text-sm text-[var(--status-unpaid)]">
                      {formatVnd(filteredTotal)}
                    </td>
                    <td colSpan={canManageExpenses ? 2 : 1} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      )}

      <ExpenseFormModal
        open={formModalState.open}
        onOpenChange={(open) => setFormModalState((prev) => ({ ...prev, open }))}
        year={selectedYear}
        expense={formModalState.expense}
        onSave={handleSaveExpense}
      />

      <BillLightboxModal
        open={Boolean(lightboxExpense)}
        onOpenChange={(open) => {
          if (!open) setLightboxExpense(null);
        }}
        expense={lightboxExpense}
      />

      <Dialog
        open={Boolean(deletingExpense)}
        onOpenChange={(open) => {
          if (!open && !deletingSubmitting) setDeletingExpense(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận xoá khoản chi</DialogTitle>
            <DialogDescription>
              Bạn chắc chắn muốn xoá khoản chi{' '}
              <span className="font-semibold text-[var(--text-primary)]">
                {deletingExpense?.title}
              </span>{' '}
              ({deletingExpense ? formatVnd(deletingExpense.amount) : ''})?
              {deletingExpense?.bill_image_path
                ? ' Ảnh hoá đơn đính kèm cũng sẽ được xoá khỏi kho lưu trữ.'
                : ''}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              disabled={deletingSubmitting}
              onClick={() => setDeletingExpense(null)}
            >
              Huỷ
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deletingSubmitting}
              onClick={() => void handleConfirmDelete()}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Xác nhận xoá</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
