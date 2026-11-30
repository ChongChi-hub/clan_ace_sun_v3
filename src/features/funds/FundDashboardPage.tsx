import { useDeferredValue, useState } from 'react';
import { ClipboardList, Loader2, RefreshCw, Search } from 'lucide-react';
import { useAppShell } from '../../components/layout/AppShell';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { useToast } from '../../components/ui/Toast';
import {
  compareMembersByRoleAndOrder,
  computeFundSummary,
  isMemberBillableForMonth,
  isMemberInActiveRoster,
  isMemberVisibleInYearMatrix,
} from '../../lib/clan-rules';
import { formatVnd } from '../../lib/format';
import type { ClanRole, EntryType, FundEntry, Member } from '../../types/database';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../auth/permissions';
import { DonationFineModal } from './DonationFineModal';
import { FundCellModal } from './FundCellModal';
import { FundKpiCards } from './FundKpiCards';
import { FundMatrixTable, type MemberMatrixRow } from './FundMatrixTable';
import { QuickReportModal } from './QuickReportModal';
import { getLocalCalendarUtcMidnight, useFundData } from './useFundData';

type StatusFilter = 'all' | 'active' | 'unpaid_current' | 'left';
type RoleFilter = 'all' | ClanRole;

const CLAN_ROLES: ClanRole[] = [
  'Leader',
  'Co-Leader',
  'QTV',
  'Thành viên chính thức',
  'Thành viên',
];

/**
 * Main Fund Dashboard & Monthly Income Matrix page (`/`).
 * Combines 5 KPI summary cards, filterable sticky-column matrix, split-permission modals, and Quick Unpaid Report.
 */
export function FundDashboardPage() {
  const { selectedYear } = useAppShell();
  const { profile } = useAuth();
  const { toast } = useToast();

  const {
    members,
    yearEntries,
    yearExpenses,
    settings,
    allTimeIncome,
    allTimeExpense,
    loading,
    error,
    reload,
    insertMonthlyFundEntry,
    updateMonthlyFundEntry,
    deleteMonthlyFundEntry,
    insertDonationOrFine,
    updateDonationOrFine,
    deleteDonationOrFine,
  } = useFundData(selectedYear);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [cellModalState, setCellModalState] = useState<{
    open: boolean;
    member: Member | null;
    month: number;
    entryId: string | null;
  }>({ open: false, member: null, month: 1, entryId: null });

  const [donationFineState, setDonationFineState] = useState<{
    open: boolean;
    member: Member | null;
    entryType: Extract<EntryType, 'donation' | 'fine'>;
  }>({ open: false, member: null, entryType: 'donation' });

  const [quickReportOpen, setQuickReportOpen] = useState(false);

  const canCreate = hasPermission(profile, 'can_create_fund');
  const canEditDelete = hasPermission(profile, 'can_edit_delete_fund');

  const now = new Date();
  const refDate = getLocalCalendarUtcMidnight();
  const defaultReportMonth = selectedYear === now.getFullYear() ? now.getMonth() + 1 : 1;

  // Derive KPIs during render
  const kpis = computeFundSummary({
    members,
    yearEntries,
    yearExpenses,
    allTimeIncome,
    allTimeExpense,
    settings,
    refDate,
  });

  // Group year entries by member_id during render
  const entriesByMember = new Map<string, FundEntry[]>();
  for (const entry of yearEntries) {
    const list = entriesByMember.get(entry.member_id);
    if (list) {
      list.push(entry);
    } else {
      entriesByMember.set(entry.member_id, [entry]);
    }
  }

  const normalizedQuery = deferredSearch.trim().toLowerCase();

  // Derive visible and filtered matrix rows during render (ordered Leader -> Co-Leader -> QTV -> Thành viên)
  const allYearRows: MemberMatrixRow[] = members
    .filter((member) => isMemberVisibleInYearMatrix(member, selectedYear, yearEntries, refDate))
    .sort(compareMembersByRoleAndOrder)
    .map((member) => {
      const memberEntries = entriesByMember.get(member.id) ?? [];
      const monthlyEntries = new Map<number, FundEntry>();
      const donationEntries: FundEntry[] = [];
      const fineEntries: FundEntry[] = [];
      let donationTotal = 0;
      let fineTotal = 0;
      let rowTotal = 0;

      for (const entry of memberEntries) {
        rowTotal += entry.amount;
        if (entry.entry_type === 'monthly' && entry.month !== null) {
          monthlyEntries.set(entry.month, entry);
        } else if (entry.entry_type === 'donation') {
          donationEntries.push(entry);
          donationTotal += entry.amount;
        } else if (entry.entry_type === 'fine') {
          fineEntries.push(entry);
          fineTotal += entry.amount;
        }
      }

      return {
        member,
        monthlyEntries,
        donationEntries,
        fineEntries,
        donationTotal,
        fineTotal,
        rowTotal,
      };
    });

  const filteredRows = allYearRows.filter((row) => {
    const { member } = row;
    if (normalizedQuery) {
      const matchesName = member.ingame_name.toLowerCase().includes(normalizedQuery);
      const matchesId = member.game_id.toLowerCase().includes(normalizedQuery);
      const matchesFb = (member.facebook_name ?? '').toLowerCase().includes(normalizedQuery);
      if (!matchesName && !matchesId && !matchesFb) {
        return false;
      }
    }

    if (roleFilter !== 'all' && member.clan_role !== roleFilter) {
      return false;
    }

    if (statusFilter === 'active') {
      return isMemberInActiveRoster(member, refDate);
    }
    if (statusFilter === 'left') {
      return !isMemberInActiveRoster(member, refDate);
    }
    if (statusFilter === 'unpaid_current') {
      if (!isMemberBillableForMonth(member, selectedYear, defaultReportMonth)) {
        return false;
      }
      const paid = row.monthlyEntries.get(defaultReportMonth)?.amount ?? 0;
      return paid < settings.monthly_fund_amount;
    }

    return true;
  });

  const isFiltered = Boolean(normalizedQuery) || roleFilter !== 'all' || statusFilter !== 'all';

  // Resolve fresh entry references for open modals
  const activeCellEntry =
    cellModalState.entryId !== null
      ? (yearEntries.find((e) => e.id === cellModalState.entryId) ?? null)
      : cellModalState.member
        ? (yearEntries.find(
            (e) =>
              e.member_id === cellModalState.member!.id &&
              e.entry_type === 'monthly' &&
              e.month === cellModalState.month
          ) ?? null)
        : null;

  const activeDonationFineEntries = donationFineState.member
    ? yearEntries
        .filter(
          (e) =>
            e.member_id === donationFineState.member!.id &&
            e.entry_type === donationFineState.entryType
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
    : [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Tổng quan &amp; Ma trận Thu quỹ {selectedYear}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Mức quỹ chuẩn:{' '}
            <span className="font-mono-data font-semibold text-[var(--text-primary)]">
              {formatVnd(settings.monthly_fund_amount)}
            </span>
            /tháng • Nhấp vào từng ô tháng, ủng hộ hoặc tiền phạt để cập nhật.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void reload()}
            disabled={loading}
            aria-label="Tải lại dữ liệu quỹ"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span className="hidden sm:inline">Làm mới</span>
          </Button>
          <Button type="button" variant="primary" size="md" onClick={() => setQuickReportOpen(true)}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            <span>Xuất báo cáo nhanh</span>
          </Button>
        </div>
      </div>

      <FundKpiCards
        year={selectedYear}
        kpis={kpis}
        openingBalance={settings.opening_balance}
      />

      {/* Toolbar: Search + Role Filter + Status Filter */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative sm:col-span-2 lg:col-span-6">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <Input
            aria-label="Tìm kiếm thành viên"
            placeholder="Tìm tên Ingame, ID Game hoặc Facebook..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="lg:col-span-3">
          <Select
            aria-label="Lọc theo chức vụ"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
          >
            <option value="all">Tất cả chức vụ</option>
            {CLAN_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </Select>
        </div>

        <div className="lg:col-span-3">
          <Select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="unpaid_current">Chưa đóng đủ T{defaultReportMonth}</option>
            <option value="left">Đã rời clan</option>
          </Select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-[var(--status-unpaid)]/40 bg-[var(--status-unpaid-bg)] px-4 py-3 text-sm text-[var(--status-unpaid)]"
        >
          <span>{error}</span>
          <Button type="button" size="sm" variant="secondary" onClick={() => void reload()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading && members.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-14 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--brand-amber)]" aria-hidden="true" />
          <span>Đang tải ma trận thu quỹ năm {selectedYear}...</span>
        </div>
      ) : (
        <FundMatrixTable
          year={selectedYear}
          rows={filteredRows}
          monthlyFee={settings.monthly_fund_amount}
          refDate={refDate}
          isFiltered={isFiltered}
          onSelectMonthCell={(member, month, entry) =>
            setCellModalState({
              open: true,
              member,
              month,
              entryId: entry?.id ?? null,
            })
          }
          onSelectDonationFineCell={(member, entryType) =>
            setDonationFineState({
              open: true,
              member,
              entryType,
            })
          }
        />
      )}

      <FundCellModal
        open={cellModalState.open}
        onOpenChange={(open) => setCellModalState((prev) => ({ ...prev, open }))}
        member={cellModalState.member}
        year={selectedYear}
        month={cellModalState.month}
        entry={activeCellEntry}
        monthlyFee={settings.monthly_fund_amount}
        canCreate={canCreate}
        canEditDelete={canEditDelete}
        onInsert={async (amount, note) => {
          if (!cellModalState.member) return;
          await insertMonthlyFundEntry({
            memberId: cellModalState.member.id,
            year: selectedYear,
            month: cellModalState.month,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã lưu thu quỹ',
            description: `${cellModalState.member.ingame_name} — Tháng ${cellModalState.month}/${selectedYear}: ${formatVnd(amount)}`,
          });
        }}
        onUpdate={async (entryId, amount, note) => {
          await updateMonthlyFundEntry({
            entryId,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã cập nhật ô quỹ',
            description: `Số tiền mới: ${formatVnd(amount)}`,
          });
        }}
        onDelete={async (entryId) => {
          await deleteMonthlyFundEntry(entryId);
          toast({
            variant: 'success',
            title: 'Đã xoá ô quỹ',
            description: 'Bản ghi thu quỹ tháng đã được xoá.',
          });
        }}
      />

      <DonationFineModal
        open={donationFineState.open}
        onOpenChange={(open) => setDonationFineState((prev) => ({ ...prev, open }))}
        member={donationFineState.member}
        year={selectedYear}
        entryType={donationFineState.entryType}
        entries={activeDonationFineEntries}
        canCreate={canCreate}
        canEditDelete={canEditDelete}
        onInsert={async (amount, note) => {
          if (!donationFineState.member) return;
          await insertDonationOrFine({
            memberId: donationFineState.member.id,
            year: selectedYear,
            entryType: donationFineState.entryType,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title:
              donationFineState.entryType === 'donation'
                ? 'Đã thêm khoản ủng hộ'
                : 'Đã thêm tiền phạt',
            description: `${donationFineState.member.ingame_name}: ${formatVnd(amount)}`,
          });
        }}
        onUpdate={async (entryId, amount, note) => {
          await updateDonationOrFine({
            entryId,
            amount,
            note,
            updatedBy: profile?.id ?? null,
          });
          toast({
            variant: 'success',
            title: 'Đã cập nhật giao dịch',
            description: `Số tiền mới: ${formatVnd(amount)}`,
          });
        }}
        onDelete={async (entryId) => {
          await deleteDonationOrFine(entryId);
          toast({
            variant: 'success',
            title: 'Đã xoá giao dịch',
          });
        }}
      />

      <QuickReportModal
        open={quickReportOpen}
        onOpenChange={setQuickReportOpen}
        year={selectedYear}
        defaultMonth={defaultReportMonth}
        monthlyFee={settings.monthly_fund_amount}
        members={members}
        yearEntries={yearEntries}
      />
    </div>
  );
}
