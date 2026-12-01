import { useCallback, useDeferredValue, useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Clock, Download, Loader2, RefreshCw, Search, Trophy } from 'lucide-react';
import { useAppShell } from '../../components/layout/AppShell';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { compareMembersByRoleAndOrder, isMemberInActiveRoster } from '../../lib/clan-rules';
import { cn } from '../../lib/cn';
import { exportElementToPng } from '../../lib/export-png';
import { fetchAllPages } from '../../lib/pagination';
import { supabase } from '../../lib/supabase';
import type { Member, TtvMonthlySnapshot, TtvRecord } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { canAccessBranch, hasPermission } from '../auth/permissions';
import { getLocalCalendarUtcMidnight } from '../funds/useFundData';
import { TtvMatrixTable, type TtvMatrixRow } from './TtvMatrixTable';
import { TtvPodium, type TtvPodiumEntry } from './TtvPodium';

const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function getDefaultTtvMonth(year: number): number {
  const now = new Date();
  return year === now.getFullYear() ? now.getMonth() + 1 : 1;
}

/**
 * Đua Top TTV Leaderboard page (`/ttv`).
 * Defaults to the current month's race, ranking Top 3 Podium and matrix rows by the selected month (or full year).
 */
export function TtvPage() {
  const { selectedYear } = useAppShell();
  const { profile } = useAuth();
  const { toast } = useToast();

  const canManageTtv = hasPermission(profile, 'can_manage_ttv');

  const [members, setMembers] = useState<Member[]>([]);
  const [ttvRecords, setTtvRecords] = useState<TtvRecord[]>([]);
  const [snapshots, setSnapshots] = useState<TtvMonthlySnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [archivingMonth, setArchivingMonth] = useState(false);
  const [togglingSnapshotIds, setTogglingSnapshotIds] = useState<Set<string>>(() => new Set());

  const [podiumPeriod, setPodiumPeriod] = useState<'year' | number>(() =>
    getDefaultTtvMonth(selectedYear)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [savingCellKeys, setSavingCellKeys] = useState<Set<string>>(() => new Set());

  const captureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPodiumPeriod(getDefaultTtvMonth(selectedYear));
  }, [selectedYear]);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      let rpcMembers: Member[] | null = null;
      let rpcRecords: TtvRecord[] | null = null;

      const snapshotsPromise = supabase
        .from('ttv_monthly_snapshots')
        .select('*')
        .eq('year', selectedYear)
        .order('month', { ascending: false })
        .order('rank', { ascending: true })
        .then(
          (res) => res,
          () => ({ data: null, error: { message: 'missing_table' } })
        );

      if (typeof supabase.rpc === 'function') {
        try {
          const rpcRes = await supabase.rpc('get_shared_ttv_leaderboard', {
            p_year: selectedYear,
          });
          const payload = rpcRes?.data as
            | { members?: unknown; ttv_records?: unknown }
            | null
            | undefined;
          if (
            !rpcRes?.error &&
            payload &&
            Array.isArray(payload.members) &&
            Array.isArray(payload.ttv_records)
          ) {
            rpcMembers = payload.members as Member[];
            rpcRecords = payload.ttv_records as TtvRecord[];
          }
        } catch {
          // Fall back to direct table queries when RPC is unavailable
        }
      }

      const [membersData, recordsData, snapshotsRes] = await Promise.all([
        rpcMembers !== null
          ? Promise.resolve(rpcMembers)
          : fetchAllPages<Member>((from, to) =>
              supabase
                .from('members')
                .select('*')
                .order('sort_order', { ascending: true })
                .order('ingame_name', { ascending: true })
                .order('id', { ascending: true })
                .range(from, to)
            ),
        rpcRecords !== null
          ? Promise.resolve(rpcRecords)
          : fetchAllPages<TtvRecord>((from, to) =>
              supabase
                .from('ttv_records')
                .select('*')
                .eq('year', selectedYear)
                .order('id', { ascending: true })
                .range(from, to)
            ),
        snapshotsPromise,
      ]);

      if (!mountedRef.current || seq !== requestSeqRef.current) {
        return;
      }

      setMembers(membersData);
      setTtvRecords(recordsData);
      if (!snapshotsRes.error && Array.isArray(snapshotsRes.data)) {
        setSnapshots(snapshotsRes.data as TtvMonthlySnapshot[]);
      } else {
        setSnapshots([]);
      }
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

  // Sort matrix rows descending by active month (or yearTotal when viewing full year)
  const activeMonth = typeof podiumPeriod === 'number' ? podiumPeriod : null;
  const getRowRankScore = (row: TtvMatrixRow) =>
    activeMonth !== null ? (row.monthCounts.get(activeMonth) ?? 0) : row.yearTotal;

  allRows.sort((a, b) => {
    const scoreDiff = getRowRankScore(b) - getRowRankScore(a);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    if (b.yearTotal !== a.yearTotal) {
      return b.yearTotal - a.yearTotal;
    }
    return compareMembersByRoleAndOrder(a.member, b.member);
  });

  // Podium entries (ranked over ALL eligible members, independent of table search filter)
  const podiumEntries: TtvPodiumEntry[] = allRows.map((row) => ({
    member: row.member,
    score: getRowRankScore(row),
  }));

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
    if (!canManageTtv || !canAccessBranch(profile, member.branch)) return;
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

  const hasRankedMembersForActiveMonth =
    activeMonth !== null && podiumEntries.some((entry) => entry.score > 0);

  const handleExportPng = async () => {
    if (!captureRef.current) return;
    setExportingPng(true);
    try {
      const monthSlug = podiumPeriod === 'year' ? 'ca-nam' : podiumPeriod;
      await exportElementToPng(
        captureRef.current,
        `dua-top-ttv-thang-${monthSlug}-${selectedYear}.png`
      );
      toast({
        variant: 'success',
        title: 'Đã xuất ảnh PNG',
        description: `Đã tải xuống bảng xếp hạng ${periodLabel}.`,
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Không thể xuất ảnh PNG',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setExportingPng(false);
    }
  };

  const handleArchiveTopTtv = async () => {
    if (!canManageTtv || activeMonth === null) return;
    const topThree = podiumEntries.filter((entry) => entry.score > 0).slice(0, 3);
    if (topThree.length === 0) return;

    setArchivingMonth(true);
    try {
      const payload = topThree.map((entry, idx) => ({
        year: selectedYear,
        month: activeMonth,
        rank: (idx + 1) as 1 | 2 | 3,
        member_id: entry.member.id,
        member_name: entry.member.ingame_name,
        count: entry.score,
        archived_by: profile?.id ?? null,
      }));

      const { data, error: upsertError } = await supabase
        .from('ttv_monthly_snapshots')
        .upsert(payload, { onConflict: 'year,month,rank' })
        .select();

      if (upsertError) {
        throw new Error(upsertError.message || 'Không thể chốt Top TTV tháng này.');
      }

      const savedRows = (Array.isArray(data) ? data : []) as TtvMonthlySnapshot[];
      setSnapshots((prev) => {
        const remaining = prev.filter((item) => item.month !== activeMonth);
        const merged = [...remaining, ...savedRows];
        merged.sort((a, b) => (b.month !== a.month ? b.month - a.month : a.rank - b.rank));
        return merged;
      });

      toast({
        variant: 'success',
        title: `Đã chốt Top TTV tháng ${activeMonth}/${selectedYear}`,
        description: `Đã lưu trữ Top ${topThree.length} vào lịch sử vinh danh.`,
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lỗi chốt Top TTV',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setArchivingMonth(false);
    }
  };

  const handleToggleRewardPaid = async (snapshot: TtvMonthlySnapshot) => {
    if (!canManageTtv) return;
    const nextPaid = !snapshot.reward_paid;
    const nextPaidAt = nextPaid ? new Date().toISOString() : null;

    setTogglingSnapshotIds((prev) => {
      const next = new Set(prev);
      next.add(snapshot.id);
      return next;
    });
    try {
      const { data, error: updateError } = await supabase
        .from('ttv_monthly_snapshots')
        .update({
          reward_paid: nextPaid,
          paid_at: nextPaidAt,
        })
        .eq('id', snapshot.id)
        .select()
        .single();

      if (updateError) {
        throw new Error(updateError.message || 'Không thể cập nhật trạng thái trao thưởng.');
      }

      const updated = (data as TtvMonthlySnapshot | null) ?? {
        ...snapshot,
        reward_paid: nextPaid,
        paid_at: nextPaidAt,
      };
      setSnapshots((prev) =>
        prev.map((item) => (item.id === snapshot.id ? updated : item))
      );
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Lỗi cập nhật trao thưởng',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTogglingSnapshotIds((prev) => {
        const next = new Set(prev);
        next.delete(snapshot.id);
        return next;
      });
    }
  };

  // Group archived snapshots by month (already ordered month DESC, rank ASC)
  const snapshotsByMonth: Array<{ month: number; items: TtvMonthlySnapshot[] }> = [];
  for (const snap of snapshots) {
    const existingGroup = snapshotsByMonth.find((g) => g.month === snap.month);
    if (existingGroup) {
      existingGroup.items.push(snap);
    } else {
      snapshotsByMonth.push({ month: snap.month, items: [snap] });
    }
  }
  snapshotsByMonth.sort((a, b) => b.month - a.month);
  for (const group of snapshotsByMonth) {
    group.items.sort((a, b) => a.rank - b.rank);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Đua Top TTV — Năm <span className="font-mono-data">{selectedYear}</span>
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">
            Bảng đua top tuyển thành viên theo từng tháng để xét thưởng; chọn tháng để xem xếp hạng &amp; Top 3 tương ứng.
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
              {MONTHS.map((m) => (
                <option key={m} value={String(m)}>
                  Tháng {m}/{selectedYear}
                </option>
              ))}
              <option value="year">Cả năm {selectedYear}</option>
            </Select>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleExportPng()}
            disabled={loading || exportingPng}
          >
            {exportingPng ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Tải ảnh PNG
          </Button>

          {canManageTtv && hasRankedMembersForActiveMonth && activeMonth !== null && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleArchiveTopTtv()}
              disabled={loading || archivingMonth}
            >
              {archivingMonth ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Chốt Top TTV tháng {activeMonth}
            </Button>
          )}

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
          <div ref={captureRef} className="flex flex-col gap-6">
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
              activeMonth={activeMonth}
              canManageTtv={canManageTtv}
              canEditMember={(member) => canAccessBranch(profile, member.branch)}
              savingCellKeys={savingCellKeys}
              isFiltered={Boolean(normalizedQuery)}
              onAdjustScore={handleAdjustScore}
              onSetScore={persistCellScore}
            />
          </div>

          <section aria-labelledby="ttv-history-heading" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Award className="h-5 w-5 text-[var(--brand-amber)]" aria-hidden="true" />
              <h2
                id="ttv-history-heading"
                className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]"
              >
                Lịch sử vinh danh Top TTV các tháng trước
              </h2>
            </div>

            {snapshotsByMonth.length === 0 ? (
              <Card className="px-4 py-6 text-center text-sm text-[var(--text-muted)]">
                Chưa có dữ liệu chốt Top TTV nào trong năm {selectedYear}.
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {snapshotsByMonth.map(({ month, items }) => (
                  <Card key={month} className="flex flex-col gap-3 p-4">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        Tháng {month}/{selectedYear}
                      </span>
                      <span className="text-xs text-[var(--text-muted)]">
                        Top {items.length}
                      </span>
                    </div>

                    <div className="flex flex-col gap-2">
                      {items.map((snap) => {
                        const isToggling = togglingSnapshotIds.has(snap.id);
                        return (
                          <div
                            key={snap.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-subtle)]/50 px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                                    snap.rank === 1 &&
                                      'bg-amber-500/20 text-amber-400',
                                    snap.rank === 2 &&
                                      'bg-slate-400/20 text-slate-300',
                                    snap.rank === 3 &&
                                      'bg-orange-500/20 text-orange-400'
                                  )}
                                >
                                  #{snap.rank}
                                </span>
                                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                  {snap.member_name}
                                </span>
                              </div>
                              <p className="mt-0.5 pl-7 text-xs text-[var(--text-muted)] font-mono-data">
                                {snap.count} thành viên
                              </p>
                            </div>

                            {canManageTtv ? (
                              <Button
                                variant={snap.reward_paid ? 'secondary' : 'ghost'}
                                size="sm"
                                disabled={isToggling}
                                onClick={() => void handleToggleRewardPaid(snap)}
                                className={cn(
                                  'shrink-0 text-xs',
                                  snap.reward_paid
                                    ? 'border-[var(--status-paid)]/40 bg-[var(--status-paid-bg)] text-[var(--status-paid)]'
                                    : 'text-[var(--text-muted)]'
                                )}
                              >
                                {isToggling ? (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                ) : snap.reward_paid ? (
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {snap.reward_paid ? 'Đã trao thưởng' : 'Chưa trao'}
                              </Button>
                            ) : (
                              <span
                                className={cn(
                                  'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium',
                                  snap.reward_paid
                                    ? 'bg-[var(--status-paid-bg)] text-[var(--status-paid)]'
                                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                                )}
                              >
                                {snap.reward_paid ? (
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                )}
                                {snap.reward_paid ? 'Đã trao thưởng' : 'Chưa trao'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
