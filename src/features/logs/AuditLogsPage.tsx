import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FilterX,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Badge, type BadgeVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { AuditLog } from '../../types/database';
import {
  buildAuditDiffEntries,
  formatAuditTimestamp,
  toLocalDateKey,
  type FormattedDiffEntry,
} from './audit-diff';

const DISPLAY_PAGE_SIZE = 50;

function getActionBadgeVariant(action: string): BadgeVariant {
  const lower = action.toLowerCase();
  if (lower.includes('xoá') || lower.includes('xóa') || lower.includes('rời clan')) {
    return 'danger';
  }
  if (lower.includes('thêm') || lower.includes('điền') || lower.includes('khôi phục')) {
    return 'success';
  }
  if (lower.includes('đăng ký')) {
    return 'warning';
  }
  if (lower.includes('cập nhật')) {
    return 'cobalt';
  }
  return 'neutral';
}

function AuditDiffView({ log }: { log: AuditLog }) {
  const entries = useMemo(() => buildAuditDiffEntries(log), [log]);

  if (entries.length === 0) {
    return <span className="text-xs text-[var(--text-muted)]">Không có thay đổi trường dữ liệu</span>;
  }

  return (
    <ul className="flex flex-col gap-1 text-xs">
      {entries.map((entry: FormattedDiffEntry) => (
        <li key={entry.key} className="flex flex-wrap items-baseline gap-1.5 leading-relaxed">
          <span className="font-medium text-[var(--text-primary)]">{entry.label}: </span>
          {entry.oldText !== null ? (
            <span className="font-mono-data text-[var(--text-muted)]">
              {entry.oldText} → <span className="font-semibold text-[var(--text-primary)]">{entry.newText}</span>
            </span>
          ) : (
            <span className="font-mono-data font-semibold text-[var(--status-paid)]">{entry.newText}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Immutable Audit Logs Viewer (`/logs`).
 * Strictly read-only chronological log stream powered by PostgreSQL triggers, with multi-criteria filtering.
 */
export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [actorFilter, setActorFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadLogs = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const rows = await fetchAllPages<AuditLog>(
        (from, to) =>
          supabase
            .from('audit_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to),
        'Không thể tải nhật ký hoạt động.'
      );

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      setLogs(rows);
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể tải nhật ký hoạt động.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadLogs();
    return () => {
      mountedRef.current = false;
    };
  }, [loadLogs]);

  const actorOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const log of logs) {
      if (log.actor_display) {
        unique.add(log.actor_display);
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [logs]);

  const actionOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const log of logs) {
      if (log.action) {
        unique.add(log.action);
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [logs]);

  const searchableLogs = useMemo(
    () =>
      logs.map((log) => {
        const diffText = buildAuditDiffEntries(log)
          .map((e) => `${e.label} ${e.oldText ?? ''} ${e.newText ?? ''}`)
          .join(' ');
        const searchBlob = [
          log.actor_display,
          log.action,
          log.target_label ?? '',
          diffText,
          JSON.stringify(log.old_value ?? {}),
          JSON.stringify(log.new_value ?? {}),
        ]
          .join(' ')
          .toLowerCase();
        return {
          log,
          dateKey: toLocalDateKey(log.created_at),
          searchBlob,
        };
      }),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const needle = deferredSearch.trim().toLowerCase();

    return searchableLogs
      .filter(({ log, dateKey, searchBlob }) => {
        if (actorFilter !== 'all' && log.actor_display !== actorFilter) {
          return false;
        }
        if (actionFilter !== 'all' && log.action !== actionFilter) {
          return false;
        }
        if (fromDate || toDate) {
          if (!dateKey) return false;
          if (fromDate && dateKey < fromDate) return false;
          if (toDate && dateKey > toDate) return false;
        }
        if (needle && !searchBlob.includes(needle)) {
          return false;
        }
        return true;
      })
      .map((item) => item.log);
  }, [searchableLogs, actorFilter, actionFilter, fromDate, toDate, deferredSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / DISPLAY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [actorFilter, actionFilter, fromDate, toDate, deferredSearch]);

  const pagedLogs = useMemo(() => {
    const start = (safePage - 1) * DISPLAY_PAGE_SIZE;
    return filteredLogs.slice(start, start + DISPLAY_PAGE_SIZE);
  }, [filteredLogs, safePage]);

  const hasActiveFilter =
    searchQuery.trim() !== '' ||
    actorFilter !== 'all' ||
    actionFilter !== 'all' ||
    fromDate !== '' ||
    toDate !== '';

  const resetFilters = () => {
    setSearchQuery('');
    setActorFilter('all');
    setActionFilter('all');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Nhật ký Log hệ thống
            </h1>
            <Badge variant="cobalt">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Chỉ đọc · Bất biến
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Ghi nhận tự động mọi thao tác thu chi, thành viên, Đua Top TTV và phân quyền từ PostgreSQL trigger.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={() => void loadLogs()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Làm mới
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ScrollText className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
                Bộ lọc nhật ký
              </CardTitle>
              <CardDescription>
                Hiển thị{' '}
                <span className="font-mono-data font-semibold text-[var(--text-primary)]">
                  {new Intl.NumberFormat('vi-VN').format(filteredLogs.length)}
                </span>{' '}
                / {new Intl.NumberFormat('vi-VN').format(logs.length)} bản ghi
              </CardDescription>
            </div>
            {hasActiveFilter && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <FilterX className="h-4 w-4" aria-hidden="true" />
                Xoá bộ lọc
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative sm:col-span-2 lg:col-span-2">
              <Input
                label="Tìm kiếm"
                placeholder="Tìm theo đối tượng, người thao tác, giá trị..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
              <Search
                className="pointer-events-none absolute left-3 top-[38px] h-4 w-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>

            <Select
              label="Người thao tác"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
            >
              <option value="all">Tất cả người thao tác</option>
              {actorOptions.map((actor) => (
                <option key={actor} value={actor}>
                  {actor}
                </option>
              ))}
            </Select>

            <Select
              label="Hành động"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            >
              <option value="all">Tất cả hành động</option>
              {actionOptions.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </Select>

            <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1">
              <Input
                type="date"
                label="Từ ngày"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="font-mono-data"
              />
              <Input
                type="date"
                label="Đến ngày"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="font-mono-data"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)]">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <p role="alert" className="text-sm font-medium text-[var(--status-unpaid)]">
              {error}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void loadLogs()}>
              Thử lại
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Đang tải nhật ký hệ thống...
            </div>
          ) : pagedLogs.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--text-muted)]">
              {hasActiveFilter
                ? 'Không có bản ghi nhật ký nào khớp bộ lọc hiện tại.'
                : 'Chưa có nhật ký hoạt động nào.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs uppercase tracking-wider text-[var(--text-muted)]">
                    <th scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                      Thời gian
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                      Người thao tác
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                      Hành động
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold whitespace-nowrap">
                      Đối tượng
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Chi tiết thay đổi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {pagedLogs.map((log) => (
                    <tr
                      key={log.id}
                      className="align-top transition-colors hover:bg-[var(--table-row-hover)]"
                    >
                      <td className="px-4 py-3 font-mono-data text-xs text-[var(--text-muted)] whitespace-nowrap">
                        {formatAuditTimestamp(log.created_at)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                        {log.actor_display}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant={getActionBadgeVariant(log.action)}>{log.action}</Badge>
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {log.target_label || '—'}
                      </td>
                      <td className="px-4 py-3 min-w-[260px]">
                        <AuditDiffView log={log} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && !loading && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] px-4 py-3 text-xs text-[var(--text-muted)]">
              <span>
                Trang <strong className="text-[var(--text-primary)]">{safePage}</strong> / {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Trước
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                >
                  Sau
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
