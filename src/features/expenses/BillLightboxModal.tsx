import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, RefreshCw } from 'lucide-react';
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
import { formatVnd, safeExternalUrl } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { Expense } from '../../types/database';
import { CATEGORY_STYLE_MAP } from './expense-constants';

export interface BillLightboxModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expense: Expense | null;
}

/**
 * Signed-URL lightbox viewer for private `expense-bills` Storage objects.
 * Requests a short-lived signed URL (300s) each time the modal opens.
 */
export function BillLightboxModal({ open, onOpenChange, expense }: BillLightboxModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const billPath = expense?.bill_image_path ?? null;

  useEffect(() => {
    if (!open || !billPath) {
      setSignedUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setSignedUrl(null);

    supabase.storage
      .from('expense-bills')
      .createSignedUrl(billPath, 300)
      .then((res) => {
        if (cancelled) return;
        if (res.error || !res.data?.signedUrl) {
          setError(res.error?.message || 'Không thể tải liên kết ảnh hoá đơn.');
          setLoading(false);
          return;
        }
        setSignedUrl(res.data.signedUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Không thể tải ảnh hoá đơn.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, billPath, reloadTick]);

  if (!expense) {
    return null;
  }

  const externalUrl = safeExternalUrl(signedUrl);
  const badgeVariant = CATEGORY_STYLE_MAP[expense.category].badgeVariant;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{expense.title}</span>
            <Badge variant={badgeVariant}>{expense.category}</Badge>
          </DialogTitle>
          <DialogDescription>
            Ngày chi: <span className="font-mono-data">{expense.spent_at}</span> • Số tiền:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {formatVnd(expense.amount)}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4">
          {!billPath ? (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-10 text-center text-sm text-[var(--text-muted)]">
              Khoản chi này không có ảnh hoá đơn đính kèm.
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-16 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
              <span>Đang tạo liên kết xem ảnh hoá đơn...</span>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-8 text-center text-sm text-[var(--status-unpaid)]"
            >
              <p>{error}</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setReloadTick((prev) => prev + 1)}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thử lại</span>
              </Button>
            </div>
          ) : signedUrl ? (
            <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
              <img
                src={signedUrl}
                alt={`Hoá đơn: ${expense.title}`}
                className="mx-auto max-h-[65vh] w-full rounded-lg object-contain"
              />
            </div>
          ) : null}
        </div>

        <DialogFooter className="sm:justify-between">
          {externalUrl ? (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mở ảnh trong tab mới</span>
            </a>
          ) : (
            <span />
          )}
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
