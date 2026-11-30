import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { useAppShell } from '../../components/layout/AppShell';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { isMemberInActiveRoster } from '../../lib/clan-rules';
import { cn } from '../../lib/cn';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { Member, TtvRecord } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../auth/permissions';
import { getLocalCalendarUtcMidnight } from '../funds/useFundData';
import { TtvMatrixTable, type TtvMatrixRow } from './TtvMatrixTable';
import { TtvPodium, type TtvPodiumEntry } from './TtvPodium';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

/**
 * Đua Top TTV Leaderboard page (`/ttv`).
 * Displays Top 3 Podium (year or month scope) and sorted 12-month recruitment matrix with +1/-1/direct edit.
 */
export function TtvPage() {
  const { selectedYear } = useAppShell();
  const { profile } = useAuth();
  const { toast } = useToast();

  const canManageTtv = hasPermission(profile, 'can_manage_ttv');

  const [members, setMembers] = useState<Member[]>([]);
  const [ttvRecords, setTtvRecords] = useState<TtvRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [podiumPeriod, setPodiumPeriod] = useState<'year' | number>('year');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [savingCellKeys, setSavingCellKeys] = useState<Set<string>>(() => new Set());

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const [membersData, recordsData] = await Promise.all([
        fetchAllPages<Member>((from, to) =>
          supabase
            .from('members')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('ingame_name', { ascending: true })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        fetchAllPages<TtvRecord>((from, to) =>
          supabase
            .from('ttv_records')
            .select('*')
            .eq('year', selectedYear)
            .order('id', { ascending: true })
            .range(from, to)
        ),
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      setMembers(membersData);
      setTtvRecords(recordsData);
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }
      setError(err instanceof Error ? err.message : 'Không thể tải dữ liệu Đua Top TTV.');
      setLoading(false);
    }
  }, [selectedYear]);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    return () => {
      mountedRef.current = false;
    };
  }, [loadData]);

  const refDate = getLocalCalendarUtcMidnight();

  // Build lookup map of (memberId -> month -> TtvRecord) during render
  const recordByMemberMonth = new Map<string, Map<number, TtvRecord>>();
  for (const record of ttvRecords) {
    let monthMap = recordByMemberMonth.get(record.member_id);
    if (!monthMap) {
      monthMap = new Map<number, TtvRecord>();
      recordByMemberMonth.set(record.member_id, monthMap);
    }
    monthMap.set(record.month, record);
  }

  // Eligible members: currently active roster OR have any TTV record > 0 in selectedYear
  const allRows: TtvMatrixRow[] = [];
  for (const member of members) {
    const memberRecords = recordByMemberMonth.get(member.id);
    const monthCounts = new Map<number, number>();
    let yearTotal = 0;

    if (memberRecords) {
      for (const [m, rec] of memberRecords.entries()) {
        monthCounts.set(m, rec.count);
        yearTotal += rec.count;
      }
    }

    if (!isMemberInActiveRoster(member, refDate) && yearTotal <= 0) {
      continue;
    }

    allRows.push({ member, monthCounts, yearTotal });
  }

  // Sort matrix rows descending by yearTotal, tie-broken cleanly by sort_order then ingame_name
  allRows.sort((a, b) => {
    if (b.yearTotal !== a.yearTotal) {
      return b.yearTotal - a.yearTotal;
    }
    if (a.member.sort_order !== b.member.sort_order) {
      return a.member.sort_order - b.member.sort_order;
    }
    return a.member.ingame_name.localeCompare(b.member.ingame_name, 'vi');
  });

  // Podium entries (ranked over ALL eligible members, independent of table search filter)
  const podiumEntries: TtvPodiumEntry[] = [...allRows]
    .map((row) => ({
      member: row.member,
      yearTotal: row.yearTotal,
      score:
        podiumPeriod === 'year'
          ? row.yearTotal
          : (row.monthCounts.get(podiumPeriod) ?? 0),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (b.yearTotal !== a.yearTotal) {
        return b.yearTotal - a.yearTotal;
      }
      if (a.member.sort_order !== b.member.sort_order) {
        return a.member.sort_order - b.member.sort_order;
      }
      return a.member.ingame_name.localeCompare(b.member.ingame_name, 'vi');
    })
    .map(({ member, score }) => ({ member, score }));

  const periodLabel =
    podiumPeriod === 'year' ? `Cả năm ${selectedYear}` : `Tháng ${podiumPeriod}/${selectedYear}`;

  const normalizedQuery = deferredSearch.trim().toLowerCase();
  const filteredRows = normalizedQuery
    ? allRows.filter(({ member }) =>
        [member.ingame_name, member.game_id, member.facebook_name ?? '']
          .map((s) => s.toLowerCase())
          .some((h) => h.includes(normalizedQuery))
      )
    : allRows;

  const persistCellScore = async (member: Member, month: number, nextCount: number) => {
    if (!canManageTtv) return;
    const safeCount = Math.max(0, Math.round(nextCount));
    const cellKey = `${member.id}:${month}`;
    const existing = recordByMemberMonth.get(member.id)?.get(month) ?? null;

    setSavingCellKeys((prev) => {
      const next = new Set(prev);
      next.add(cellKey);
      return next;
    });
    try {
      if (existing) {
        const { data, error: updateError } = await supabase
          .from('ttv_records')
          .update({
            count: safeCount,
            updated_by: profile?.id ?? null,
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updateError) {
          throw new Error(updateError.message || 'Không thể cập nhật điểm TTV.');
        }

        const updated = data as TtvRecord;
        setTtvRecords((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      } else {
        const { data, error: insertError } = await supabase
          .from('ttv_records')
          .insert({
            member_id: member.id,
            year: selectedYear,
            month,
            count: safeCount,
            updated_by: profile?.id ?? null,
          })
          .select()
          .single();

        if (insertError) {
          throw new Error(insertError.message || 'Không thể lưu điểm TTV.');
        }

        const created = data as TtvRecord;
        setTtvRecords((prev) => [...prev, created]);
      }
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lỗi cập nhật điểm TTV',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingCellKeys((prev) => {
        const next = new Set(prev);
        next.delete(cellKey);
        return next;
      });
    }
  };

  const handleAdjustScore = (member: Member, month: number, delta: 1 | -1) => {
    const current = recordByMemberMonth.get(member.id)?.get(month)?.count ?? 0;
    const next = Math.max(0, current + delta);
    if (next === current) return;
    void persistCellScore(member, month, next);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Đua Top TTV — Năm <span className="font-mono-data">{selectedYear}</span>
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Bảng xếp hạng tuyển thành viên theo năm hoặc từng tháng; dữ liệu đồng bộ trực tiếp với thành tích T1–T12.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select
              aria-label="Chọn kỳ xếp hạng Top 3"
              value={String(podiumPeriod)}
              onChange={(e) => {
                const val = e.target.value;
                setPodiumPeriod(val === 'year' ? 'year' : Number(val));
              }}
            >
              <option value="year">Cả năm {selectedYear}</option>
              {MONTHS.map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {m}/{selectedYear}
                </option>
              ))}
            </Select>
          </div>

          <Button variant="secondary" size="sm" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
            Làm mới
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-3 text-sm text-[var(--status-unpaid)]"
        >
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={() => void loadData()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading && members.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 py-14 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
          <span>Đang tải bảng xếp hạng Đua Top TTV...</span>
        </Card>
      ) : (
        <>
          <TtvPodium entries={podiumEntries} periodLabel={periodLabel} />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <Input
                aria-label="Tìm thành viên trong bảng TTV"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên ingame, ID, Facebook..."
                className="pl-9"
              />
            </div>

            <p className="text-xs text-[var(--text-muted)]">
              {canManageTtv
                ? 'Dùng nút +1 / -1 hoặc nhấn trực tiếp vào số điểm để chỉnh sửa.'
                : 'Chế độ chỉ xem (bạn chưa được cấp quyền chỉnh sửa TTV).'}
            </p>
          </div>

          <TtvMatrixTable
            year={selectedYear}
            rows={filteredRows}
            refDate={refDate}
            canManageTtv={canManageTtv}
            savingCellKeys={savingCellKeys}
            isFiltered={Boolean(normalizedQuery)}
            onAdjustScore={handleAdjustScore}
            onSetScore={persistCellScore}
          />
        </>
      )}
    </div>
  );
}
