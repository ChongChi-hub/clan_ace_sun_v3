import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Coins,
  Plus,
  Trash2,
  Trophy,
  UserX,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import { formatVnd } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import type { CusEvent, CusPenaltyItem, Member } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import {
  CUS_MAP_PRESETS,
  CUS_MATCH_RULE_PRESETS,
  formatVietnameseWeekdayDate,
  getUpcomingSundayIso,
  type CusMode,
} from './cus-formatter';

type ActiveMemberOption = Pick<Member, 'id' | 'ingame_name'>;

const DEFAULT_PENALTY_AMOUNT = 200000;
const DEFAULT_PENALTY_REASON = 'Nhảy ghế / Vi phạm luật CUS';

function parseYearMonth(isoDate: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(isoDate.trim());
  if (match) {
    return { year: Number(match[1]), month: Number(match[2]) };
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function CusHistoryPanel() {
  const { profile } = useAuth();
  const { toast } = useToast();

  const [events, setEvents] = useState<CusEvent[]>([]);
  const [members, setMembers] = useState<ActiveMemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaNotice, setSchemaNotice] = useState<string | null>(null);

  // Create session form state
  const [eventDate, setEventDate] = useState<string>(() => getUpcomingSundayIso());
  const [title, setTitle] = useState('Custom Giao Lưu Cuối Tuần');
  const [mapName, setMapName] = useState<string>(CUS_MAP_PRESETS[0]);
  const [mode, setMode] = useState<CusMode>('DUO');
  const [matchRule, setMatchRule] = useState<string>(CUS_MATCH_RULE_PRESETS[0]);
  const [top1Team, setTop1Team] = useState('');
  const [top2Team, setTop2Team] = useState('');
  const [top3Team, setTop3Team] = useState('');
  const [prize1Amount, setPrize1Amount] = useState('160000');
  const [prize2Amount, setPrize2Amount] = useState('120000');
  const [prize3Amount, setPrize3Amount] = useState('80000');
  const [bountyNotes, setBountyNotes] = useState('');

  // Penalty draft controls
  const [penalties, setPenalties] = useState<CusPenaltyItem[]>([]);
  const [penaltyMemberId, setPenaltyMemberId] = useState('');
  const [penaltyAmount, setPenaltyAmount] = useState(String(DEFAULT_PENALTY_AMOUNT));
  const [penaltyReason, setPenaltyReason] = useState(DEFAULT_PENALTY_REASON);

  const [submitting, setSubmitting] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const canSettle = Boolean(profile?.can_manage_expenses || profile?.can_create_fund);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setSchemaNotice(null);
    try {
      const [eventsRes, membersRes] = await Promise.all([
        supabase
          .from('cus_events')
          .select('*')
          .order('event_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('members')
          .select('id, ingame_name')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('ingame_name', { ascending: true }),
      ]);

      if (eventsRes.error) {
        setSchemaNotice(
          'Chưa thể tải bảng lịch sử Custom (có thể chưa chạy migration 0003_mega_upgrade.sql).'
        );
        setEvents([]);
      } else {
        const normalized = ((eventsRes.data ?? []) as CusEvent[]).map((ev) => ({
          ...ev,
          penalties: Array.isArray(ev.penalties) ? ev.penalties : [],
        }));
        setEvents(normalized);
      }

      if (!membersRes.error && Array.isArray(membersRes.data)) {
        setMembers(membersRes.data as ActiveMemberOption[]);
      }
    } catch {
      setSchemaNotice('Không thể kết nối dữ liệu Lịch sử Custom.');
      setEvents([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleAddPenalty = () => {
    if (!penaltyMemberId) {
      toast({
        variant: 'error',
        title: 'Chưa chọn thành viên vi phạm',
        description: 'Vui lòng chọn thành viên trong danh sách để thêm tiền phạt.',
      });
      return;
    }
    const member = members.find((m) => m.id === penaltyMemberId);
    if (!member) return;

    const amountNum = Math.max(0, Math.round(Number(penaltyAmount) || 0));
    if (amountNum <= 0) {
      toast({
        variant: 'error',
        title: 'Số tiền phạt không hợp lệ',
        description: 'Vui lòng nhập số tiền phạt lớn hơn 0.',
      });
      return;
    }

    const item: CusPenaltyItem = {
      member_id: member.id,
      member_name: member.ingame_name,
      amount: amountNum,
      reason: penaltyReason.trim() || DEFAULT_PENALTY_REASON,
    };

    setPenalties((prev) => [...prev, item]);
    setPenaltyMemberId('');
    setPenaltyAmount(String(DEFAULT_PENALTY_AMOUNT));
    setPenaltyReason(DEFAULT_PENALTY_REASON);
  };

  const handleRemovePenalty = (index: number) => {
    setPenalties((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !eventDate) {
      toast({
        variant: 'error',
        title: 'Thiếu thông tin buổi Custom',
        description: 'Vui lòng nhập ngày tổ chức và tên buổi Custom.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        event_date: eventDate,
        title: title.trim(),
        map_name: mapName.trim() || CUS_MAP_PRESETS[0],
        mode,
        match_rule: matchRule.trim() || CUS_MATCH_RULE_PRESETS[0],
        top1_team: top1Team.trim(),
        top2_team: top2Team.trim(),
        top3_team: top3Team.trim(),
        prize1_amount: Math.max(0, Math.round(Number(prize1Amount) || 0)),
        prize2_amount: Math.max(0, Math.round(Number(prize2Amount) || 0)),
        prize3_amount: Math.max(0, Math.round(Number(prize3Amount) || 0)),
        penalties,
        bounty_notes: bountyNotes.trim() || null,
        is_settled: false,
        created_by: profile?.id ?? null,
      };

      const { data, error } = await supabase
        .from('cus_events')
        .insert(payload)
        .select('*')
        .single();

      if (error) {
        toast({
          variant: 'error',
          title: 'Không thể lưu buổi Custom',
          description: error.message,
        });
        return;
      }

      const created = data as CusEvent;
      setEvents((prev) => [
        { ...created, penalties: Array.isArray(created.penalties) ? created.penalties : [] },
        ...prev,
      ]);

      // Reset result-specific fields for the next session
      setTop1Team('');
      setTop2Team('');
      setTop3Team('');
      setBountyNotes('');
      setPenalties([]);

      toast({
        variant: 'success',
        title: 'Đã ghi nhận kết quả Custom',
        description: 'Bạn có thể bấm "Chốt & Ghi nhận Quỹ/Chi" khi sẵn sàng thanh toán.',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Lỗi lưu dữ liệu',
        description: 'Không thể ghi nhận kết quả Custom lúc này.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleEvent = async (event: CusEvent) => {
    if (!canSettle || event.is_settled) return;

    setSettlingId(event.id);
    try {
      const { year, month } = parseYearMonth(event.event_date);
      const totalPrize =
        Number(event.prize1_amount || 0) +
        Number(event.prize2_amount || 0) +
        Number(event.prize3_amount || 0);

      if (totalPrize > 0) {
        const { error: expenseError } = await supabase.from('expenses').insert({
          year,
          month,
          title: `Thưởng ${event.title} (${event.event_date})`,
          category: 'Thẻ phòng / Sự kiện',
          amount: totalPrize,
          spent_at: event.event_date,
          note: `Top 1: ${event.top1_team} | Top 2: ${event.top2_team} | Top 3: ${event.top3_team}`,
          created_by: profile?.id ?? null,
        });

        if (expenseError) {
          toast({
            variant: 'error',
            title: 'Lỗi ghi nhận khoản chi thưởng',
            description: expenseError.message,
          });
          return;
        }
      }

      const eventPenalties = Array.isArray(event.penalties) ? event.penalties : [];
      for (const p of eventPenalties) {
        const { error: fineError } = await supabase.from('fund_entries').insert({
          member_id: p.member_id,
          year,
          entry_type: 'fine',
          month: null,
          amount: p.amount,
          note: `Phạt Custom (${event.event_date}): ${p.reason}`,
          updated_by: profile?.id ?? null,
        });

        if (fineError) {
          toast({
            variant: 'error',
            title: `Lỗi ghi nhận tiền phạt cho ${p.member_name}`,
            description: fineError.message,
          });
          return;
        }
      }

      const settledAt = new Date().toISOString();
      const { error: updateError } = await supabase
        .from('cus_events')
        .update({
          is_settled: true,
          settled_at: settledAt,
          settled_by: profile?.id ?? null,
        })
        .eq('id', event.id);

      if (updateError) {
        toast({
          variant: 'error',
          title: 'Không thể cập nhật trạng thái đã chốt',
          description: updateError.message,
        });
        return;
      }

      setEvents((prev) =>
        prev.map((item) =>
          item.id === event.id
            ? {
                ...item,
                is_settled: true,
                settled_at: settledAt,
                settled_by: profile?.id ?? null,
              }
            : item
        )
      );

      toast({
        variant: 'success',
        title: 'Đã chốt & ghi nhận Quỹ/Chi',
        description: `Đã đồng bộ ${formatVnd(totalPrize)} tiền thưởng và ${eventPenalties.length} khoản phạt.`,
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Lỗi chốt kết quả',
        description: 'Vui lòng thử lại sau.',
      });
    } finally {
      setSettlingId(null);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setDeletingId(eventId);
    try {
      const { error } = await supabase.from('cus_events').delete().eq('id', eventId);
      if (error) {
        toast({
          variant: 'error',
          title: 'Không thể xoá buổi Custom',
          description: error.message,
        });
        return;
      }
      setEvents((prev) => prev.filter((item) => item.id !== eventId));
      toast({
        variant: 'info',
        title: 'Đã xoá bản ghi Custom',
      });
    } catch {
      toast({
        variant: 'error',
        title: 'Lỗi xoá bản ghi',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left: Record new CUS result */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Trophy className="h-4 w-4 text-[var(--brand-amber)]" aria-hidden="true" />
            <span>Ghi nhận kết quả Custom</span>
          </CardTitle>
          <CardDescription>
            Lưu lại Top 1-3, tiền thưởng &amp; danh sách vi phạm để đối soát Quỹ / Chi tiêu.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleCreateEvent(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                id="cus-hist-date"
                label="Ngày diễn ra"
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="font-mono-data"
                required
              />
              <Select
                id="cus-hist-mode"
                label="Chế độ"
                value={mode}
                onChange={(e) => setMode(e.target.value as CusMode)}
              >
                <option value="SOLO">SOLO</option>
                <option value="DUO">DUO</option>
                <option value="SQUAD">SQUAD</option>
              </Select>
            </div>

            <Input
              id="cus-hist-title"
              label="Tên buổi Custom"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                id="cus-hist-map"
                label="Bản đồ (Map)"
                value={mapName}
                onChange={(e) => setMapName(e.target.value)}
              >
                {CUS_MAP_PRESETS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
              <Select
                id="cus-hist-rule"
                label="Thể lệ"
                value={matchRule}
                onChange={(e) => setMatchRule(e.target.value)}
              >
                {CUS_MATCH_RULE_PRESETS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Kết quả &amp; Tiền thưởng (VNĐ)
              </p>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                <Input
                  id="cus-hist-top1"
                  label="Top 1 (Team / Tên)"
                  containerClassName="sm:col-span-3"
                  value={top1Team}
                  onChange={(e) => setTop1Team(e.target.value)}
                  placeholder="vd: 『ACE』Meoww + ..."
                />
                <Input
                  id="cus-hist-prize1"
                  label="Thưởng Top 1"
                  type="number"
                  min={0}
                  step={1000}
                  containerClassName="sm:col-span-2"
                  value={prize1Amount}
                  onChange={(e) => setPrize1Amount(e.target.value)}
                  className="font-mono-data"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                <Input
                  id="cus-hist-top2"
                  label="Top 2 (Team / Tên)"
                  containerClassName="sm:col-span-3"
                  value={top2Team}
                  onChange={(e) => setTop2Team(e.target.value)}
                  placeholder="vd: 『ACE』TỷTỷ + ..."
                />
                <Input
                  id="cus-hist-prize2"
                  label="Thưởng Top 2"
                  type="number"
                  min={0}
                  step={1000}
                  containerClassName="sm:col-span-2"
                  value={prize2Amount}
                  onChange={(e) => setPrize2Amount(e.target.value)}
                  className="font-mono-data"
                />
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                <Input
                  id="cus-hist-top3"
                  label="Top 3 (Team / Tên)"
                  containerClassName="sm:col-span-3"
                  value={top3Team}
                  onChange={(e) => setTop3Team(e.target.value)}
                  placeholder="vd: 『ACE』Chiếnn + ..."
                />
                <Input
                  id="cus-hist-prize3"
                  label="Thưởng Top 3"
                  type="number"
                  min={0}
                  step={1000}
                  containerClassName="sm:col-span-2"
                  value={prize3Amount}
                  onChange={(e) => setPrize3Amount(e.target.value)}
                  className="font-mono-data"
                />
              </div>
            </div>

            {/* Penalties builder */}
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Danh sách phạt vi phạm ({penalties.length})
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <Select
                  id="cus-hist-penalty-member"
                  label="Thành viên vi phạm"
                  value={penaltyMemberId}
                  onChange={(e) => setPenaltyMemberId(e.target.value)}
                >
                  <option value="">-- Chọn thành viên --</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.ingame_name}
                    </option>
                  ))}
                </Select>
                <Input
                  id="cus-hist-penalty-amount"
                  label="Số tiền phạt (đ)"
                  type="number"
                  min={0}
                  step={10000}
                  value={penaltyAmount}
                  onChange={(e) => setPenaltyAmount(e.target.value)}
                  className="font-mono-data"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                <Input
                  id="cus-hist-penalty-reason"
                  label="Lý do phạt"
                  containerClassName="flex-1"
                  value={penaltyReason}
                  onChange={(e) => setPenaltyReason(e.target.value)}
                />
                <Button type="button" variant="secondary" size="md" onClick={handleAddPenalty}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Thêm phạt</span>
                </Button>
              </div>

              {penalties.length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {penalties.map((p, idx) => (
                    <li
                      key={`${p.member_id}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {p.member_name}
                        </span>
                        <span className="mx-1.5 text-[var(--text-muted)]">•</span>
                        <span className="font-mono-data font-medium text-[var(--status-unpaid)]">
                          {formatVnd(p.amount)}
                        </span>
                        <p className="truncate text-[var(--text-muted)]">{p.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemovePenalty(idx)}
                        className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-unpaid)] cursor-pointer"
                        aria-label={`Xoá phạt ${p.member_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Input
              id="cus-hist-bounty"
              label="Ghi chú Treo đầu / Ghi chú khác (tuỳ chọn)"
              value={bountyNotes}
              onChange={(e) => setBountyNotes(e.target.value)}
              placeholder="vd: Ai lụm được đầu Chiếnn, quà sinh nhật..."
            />

            <Button type="submit" className="w-full" loading={submitting}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Lưu kết quả buổi Custom</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Right: History & Settlement list */}
      <div className="flex flex-col gap-4 lg:col-span-7">
        {schemaNotice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] p-4 text-sm text-[var(--status-warning)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{schemaNotice}</span>
          </div>
        )}

        {loading ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-[var(--text-muted)]">
              Đang tải lịch sử Custom...
            </CardContent>
          </Card>
        ) : events.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <Trophy className="mx-auto mb-2 h-8 w-8 text-[var(--text-muted)] opacity-60" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Chưa có buổi Custom nào được ghi nhận
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Điền biểu mẫu bên trái để lưu kết quả trận đấu &amp; chốt tiền thưởng / phạt.
              </p>
            </CardContent>
          </Card>
        ) : (
          events.map((ev) => {
            const totalPrize =
              Number(ev.prize1_amount || 0) +
              Number(ev.prize2_amount || 0) +
              Number(ev.prize3_amount || 0);
            const evPenalties = Array.isArray(ev.penalties) ? ev.penalties : [];
            const totalFines = evPenalties.reduce((sum, p) => sum + Number(p.amount || 0), 0);

            return (
              <Card key={ev.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">{ev.title}</CardTitle>
                        {ev.is_settled ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Đã chốt Quỹ/Chi
                          </Badge>
                        ) : (
                          <Badge variant="warning">Chưa chốt</Badge>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1 font-mono-data">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatVietnameseWeekdayDate(ev.event_date)} ({ev.event_date})
                        </span>
                        <span>• {ev.map_name}</span>
                        <span>• {ev.mode}</span>
                        <span>• {ev.match_rule}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleDeleteEvent(ev.id)}
                      disabled={deletingId === ev.id}
                      className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--status-unpaid)] cursor-pointer disabled:opacity-50"
                      aria-label={`Xoá ${ev.title}`}
                      title="Xoá bản ghi"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">🥇 Top 1</p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {ev.top1_team || 'Chưa cập nhật'}
                      </p>
                      <p className="mt-0.5 font-mono-data text-xs text-[var(--brand-amber)]">
                        {formatVnd(ev.prize1_amount)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">🥈 Top 2</p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {ev.top2_team || 'Chưa cập nhật'}
                      </p>
                      <p className="mt-0.5 font-mono-data text-xs text-[var(--brand-amber)]">
                        {formatVnd(ev.prize2_amount)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5">
                      <p className="text-[11px] font-medium text-[var(--text-muted)]">🥉 Top 3</p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {ev.top3_team || 'Chưa cập nhật'}
                      </p>
                      <p className="mt-0.5 font-mono-data text-xs text-[var(--brand-amber)]">
                        {formatVnd(ev.prize3_amount)}
                      </p>
                    </div>
                  </div>

                  {evPenalties.length > 0 && (
                    <div className="rounded-lg border border-[var(--status-unpaid)]/25 bg-[var(--status-unpaid-bg)]/50 p-3">
                      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--status-unpaid)]">
                        <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Vi phạm &amp; Tiền phạt ({evPenalties.length})</span>
                      </p>
                      <ul className="space-y-1 text-xs">
                        {evPenalties.map((p, idx) => (
                          <li key={`${p.member_id}-${idx}`} className="flex justify-between gap-2">
                            <span className="text-[var(--text-primary)]">
                              <strong>{p.member_name}</strong> — {p.reason}
                            </span>
                            <span className="font-mono-data font-medium text-[var(--status-unpaid)]">
                              {formatVnd(p.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {ev.bounty_notes && (
                    <p className="text-xs text-[var(--text-muted)]">
                      <strong className="text-[var(--text-primary)]">Ghi chú:</strong>{' '}
                      {ev.bounty_notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="text-[var(--text-muted)]">
                        Tổng chi thưởng:{' '}
                        <strong className="font-mono-data text-[var(--text-primary)]">
                          {formatVnd(totalPrize)}
                        </strong>
                      </span>
                      {totalFines > 0 && (
                        <span className="text-[var(--text-muted)]">
                          Tổng thu phạt:{' '}
                          <strong className="font-mono-data text-[var(--status-paid)]">
                            {formatVnd(totalFines)}
                          </strong>
                        </span>
                      )}
                    </div>

                    {!ev.is_settled && canSettle && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={settlingId === ev.id}
                        onClick={() => void handleSettleEvent(ev)}
                      >
                        <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Chốt &amp; Ghi nhận Quỹ/Chi</span>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
