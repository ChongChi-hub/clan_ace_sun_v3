import type {
  ClanRole,
  ClanSettings,
  Expense,
  FundEntry,
  Member,
} from '../types/database';
import { formatVnd, getJoinYearMonth, toYearMonthIndex } from './format';

const BQT_ROLES = new Set<ClanRole>(['Leader', 'Co-Leader', 'QTV']);

const CLAN_ROLE_RANK: Record<ClanRole, number> = {
  Leader: 1,
  'Co-Leader': 2,
  QTV: 3,
  'Thành viên chính thức': 4,
  'Thành viên': 5,
};

/**
 * Sorts members by clan role hierarchy (Leader -> Co-Leader -> QTV -> Chính thức -> Thành viên),
 * then `sort_order`, then Vietnamese alphabetical `ingame_name`.
 */
export function compareMembersByRoleAndOrder(a: Member, b: Member): number {
  const roleDiff = (CLAN_ROLE_RANK[a.clan_role] ?? 99) - (CLAN_ROLE_RANK[b.clan_role] ?? 99);
  if (roleDiff !== 0) {
    return roleDiff;
  }
  if (a.sort_order !== b.sort_order) {
    return a.sort_order - b.sort_order;
  }
  return a.ingame_name.localeCompare(b.ingame_name, 'vi');
}

export type UnpaidStatus = 'unpaid' | 'underpaid';

/** Summary KPIs rendered on the Fund Dashboard for the selected year and all-time cash balance. */
export interface FundSummaryKpis {
  activeMemberCount: number;
  activeStaffCount: number;
  yearIncome: number;
  yearExpense: number;
  yearNet: number;
  cumulativeBalance: number;
}

/** Single unpaid or underpaid billable member row in the monthly Quick Report. */
export interface UnpaidMemberItem {
  memberId: string;
  ingameName: string;
  gameId: string;
  facebookName: string | null;
  clanRole: ClanRole;
  paidAmount: number;
  missingAmount: number;
  status: UnpaidStatus;
}

/** Monthly dues compliance snapshot used by the Quick Report modal, Messenger copy, and CSV export. */
export interface QuickReportResult {
  year: number;
  month: number;
  monthlyFee: number;
  totalBillableCount: number;
  paidCount: number;
  unpaidCount: number;
  zeroPaidCount: number;
  underpaidCount: number;
  collectedAmount: number;
  totalMissingAmount: number;
  unpaidMembers: UnpaidMemberItem[];
}

function toUtcIsoDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function extractIsoDate(value: string | null): string | null {
  if (!value) {
    return null;
  }
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  if (match) {
    return match[1];
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : toUtcIsoDate(parsed);
}

function getMonthEndIsoDate(year: number, month: number): string {
  // Day 0 of `month` (1-indexed) in Date.UTC yields the exact last day of that month.
  return toUtcIsoDate(new Date(Date.UTC(year, month, 0)));
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const text =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatMessengerMemberLine(
  item: UnpaidMemberItem,
  index: number
): string {
  const fbSuffix = item.facebookName ? ` (FB: ${item.facebookName})` : '';
  if (item.status === 'unpaid') {
    return `${index + 1}. ${item.ingameName}${fbSuffix} — Thiếu ${formatVnd(item.missingAmount)}`;
  }
  return `${index + 1}. ${item.ingameName}${fbSuffix} — Đã đóng ${formatVnd(item.paidAmount)}, thiếu ${formatVnd(item.missingAmount)}`;
}

/**
 * Returns true when the member belongs to the active clan roster on `refDate`.
 * Soft-leaved members with a paid-through `active_until` remain active through that date.
 */
export function isMemberInActiveRoster(member: Member, refDate: Date): boolean {
  if (member.is_active) {
    return true;
  }
  const activeUntil = extractIsoDate(member.active_until);
  if (!activeUntil) {
    return false;
  }
  return toUtcIsoDate(refDate) <= activeUntil;
}

/**
 * Returns true when the member should appear in the Fund Matrix for `year`:
 * either currently in the active roster, or has at least one fund entry in `year`
 * so the matrix `TỔNG CỘNG` row always reconciles with `Tổng Thu (năm)`.
 */
export function isMemberVisibleInYearMatrix(
  member: Member,
  year: number,
  yearEntries: FundEntry[],
  refDate: Date
): boolean {
  if (isMemberInActiveRoster(member, refDate)) {
    return true;
  }
  return yearEntries.some(
    (entry) =>
      entry.member_id === member.id && entry.year === year && entry.amount > 0
  );
}

/**
 * Returns true when the member owes monthly dues for `(year, month)`:
 * joined strictly before `(year, month)` and is active (or paid through month end).
 */
export function isMemberBillableForMonth(
  member: Member,
  year: number,
  month: number
): boolean {
  const targetYM = toYearMonthIndex(year, month);
  const joinYM = getJoinYearMonth(member.joined_at);
  if (targetYM <= joinYM) {
    return false;
  }

  if (member.is_active) {
    return true;
  }

  const activeUntil = extractIsoDate(member.active_until);
  if (!activeUntil) {
    return false;
  }
  return getMonthEndIsoDate(year, month) <= activeUntil;
}

/**
 * Computes the 5 Fund Dashboard KPIs: active roster counts, year-scoped income/expense/net,
 * and cross-year cumulative cash balance (`opening_balance + allTimeIncome - allTimeExpense`).
 */
export function computeFundSummary(input: {
  members: Member[];
  yearEntries: FundEntry[];
  yearExpenses: Expense[];
  allTimeIncome: number;
  allTimeExpense: number;
  settings: ClanSettings;
  refDate: Date;
}): FundSummaryKpis {
  let activeMemberCount = 0;
  let activeStaffCount = 0;

  for (const member of input.members) {
    if (!isMemberInActiveRoster(member, input.refDate)) {
      continue;
    }
    activeMemberCount += 1;
    if (BQT_ROLES.has(member.clan_role)) {
      activeStaffCount += 1;
    }
  }

  const yearIncome = input.yearEntries.reduce(
    (sum, entry) => sum + entry.amount,
    0
  );
  const yearExpense = input.yearExpenses.reduce(
    (sum, expense) => sum + expense.amount,
    0
  );
  const yearNet = yearIncome - yearExpense;
  const cumulativeBalance =
    input.settings.opening_balance + input.allTimeIncome - input.allTimeExpense;

  return {
    activeMemberCount,
    activeStaffCount,
    yearIncome,
    yearExpense,
    yearNet,
    cumulativeBalance,
  };
}

/**
 * Builds the unpaid/underpaid Quick Report for `(year, month)` by checking monthly dues
 * for every billable member against `monthlyFee`.
 */
export function buildUnpaidQuickReport(input: {
  members: Member[];
  yearEntries: FundEntry[];
  year: number;
  month: number;
  monthlyFee: number;
}): QuickReportResult {
  const { members, yearEntries, year, month, monthlyFee } = input;
  const paidByMember = new Map<string, number>();
  let collectedAmount = 0;

  for (const entry of yearEntries) {
    if (
      entry.entry_type !== 'monthly' ||
      entry.year !== year ||
      entry.month !== month
    ) {
      continue;
    }
    collectedAmount += entry.amount;
    paidByMember.set(
      entry.member_id,
      (paidByMember.get(entry.member_id) ?? 0) + entry.amount
    );
  }

  const billableMembers = members
    .filter((member) => isMemberBillableForMonth(member, year, month))
    .sort(compareMembersByRoleAndOrder);

  const unpaidMembers: UnpaidMemberItem[] = [];
  let paidCount = 0;
  let zeroPaidCount = 0;
  let underpaidCount = 0;
  let totalMissingAmount = 0;

  for (const member of billableMembers) {
    const paidAmount = paidByMember.get(member.id) ?? 0;
    if (paidAmount >= monthlyFee) {
      paidCount += 1;
      continue;
    }

    const missingAmount = monthlyFee - paidAmount;
    const status: UnpaidStatus = paidAmount === 0 ? 'unpaid' : 'underpaid';
    if (status === 'unpaid') {
      zeroPaidCount += 1;
    } else {
      underpaidCount += 1;
    }
    totalMissingAmount += missingAmount;

    unpaidMembers.push({
      memberId: member.id,
      ingameName: member.ingame_name,
      gameId: member.game_id,
      facebookName: member.facebook_name,
      clanRole: member.clan_role,
      paidAmount,
      missingAmount,
      status,
    });
  }

  return {
    year,
    month,
    monthlyFee,
    totalBillableCount: billableMembers.length,
    paidCount,
    unpaidCount: unpaidMembers.length,
    zeroPaidCount,
    underpaidCount,
    collectedAmount,
    totalMissingAmount,
    unpaidMembers,
  };
}

/**
 * Formats a Messenger/Zalo-ready Vietnamese summary separating unpaid (`0 đ`)
 * and underpaid (`< monthlyFee`) members.
 */
export function formatMessengerUnpaidText(
  report: QuickReportResult,
  generatedDateLabel: string
): string {
  const lines: string[] = [
    `[CLAN ACE SUN] BÁO CÁO QUỸ THÁNG ${report.month}/${report.year}`,
    `Ngày chốt: ${generatedDateLabel}`,
    `Đã đóng đủ: ${report.paidCount}/${report.totalBillableCount} TV | Chưa hoàn thành: ${report.unpaidCount} TV`,
    `Tổng thu tháng ${report.month}: ${formatVnd(report.collectedAmount)}`,
  ];

  if (report.unpaidMembers.length === 0) {
    lines.push(
      '',
      `Tất cả thành viên đã hoàn thành quỹ tháng ${report.month}/${report.year}.`
    );
    return lines.join('\n');
  }

  const zeroPaid = report.unpaidMembers.filter(
    (item) => item.status === 'unpaid'
  );
  const underpaid = report.unpaidMembers.filter(
    (item) => item.status === 'underpaid'
  );

  if (zeroPaid.length > 0) {
    lines.push('', `Chưa đóng (${zeroPaid.length}):`);
    zeroPaid.forEach((item, index) => {
      lines.push(formatMessengerMemberLine(item, index));
    });
  }

  if (underpaid.length > 0) {
    lines.push('', `Đóng thiếu (${underpaid.length}):`);
    underpaid.forEach((item, index) => {
      lines.push(formatMessengerMemberLine(item, index));
    });
  }

  lines.push('', `Tổng còn thiếu: ${formatVnd(report.totalMissingAmount)}`);
  return lines.join('\n');
}

/**
 * Builds a UTF-8 BOM CSV export listing unpaid and underpaid members for Excel.
 */
export function buildUnpaidReportCsv(report: QuickReportResult): string {
  const header = [
    'STT',
    'Tên Ingame',
    'ID Game',
    'Facebook',
    'Chức vụ',
    'Đã đóng',
    'Còn thiếu',
    'Trạng thái',
  ]
    .map(escapeCsvCell)
    .join(',');

  const rows = report.unpaidMembers.map((item, index) => {
    const statusLabel = item.status === 'unpaid' ? 'Chưa đóng' : 'Đóng thiếu';
    return [
      index + 1,
      item.ingameName,
      item.gameId,
      item.facebookName ?? '',
      item.clanRole,
      item.paidAmount,
      item.missingAmount,
      statusLabel,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}
