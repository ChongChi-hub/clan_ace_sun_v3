import { describe, it, expect } from 'vitest';
import {
  compareMembersByRoleAndOrder,
  isMemberInActiveRoster,
  isMemberVisibleInYearMatrix,
  isMemberBillableForMonth,
  computeFundSummary,
  buildUnpaidQuickReport,
  formatMessengerUnpaidText,
  buildUnpaidReportCsv,
} from '../lib/clan-rules';
import type {
  ClanSettings,
  Expense,
  FundEntry,
  Member,
} from '../types/database';

function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: 'm-1',
    ingame_name: '『ACE』Tester',
    game_id: '100001',
    facebook_name: 'Tester FB',
    facebook_url: 'https://facebook.com/tester',
    clan_role: 'Thành viên',
    recruited_by_member_id: null,
    joined_at: '2026-01-15',
    is_active: true,
    left_at: null,
    active_until: null,
    sort_order: 1,
    created_at: '2026-01-15T00:00:00Z',
    updated_at: '2026-01-15T00:00:00Z',
    ...overrides,
  };
}

function makeEntry(overrides: Partial<FundEntry> = {}): FundEntry {
  return {
    id: 'fe-1',
    member_id: 'm-1',
    year: 2026,
    entry_type: 'monthly',
    month: 12,
    amount: 50000,
    note: null,
    updated_by: null,
    created_at: '2026-12-05T00:00:00Z',
    updated_at: '2026-12-05T00:00:00Z',
    ...overrides,
  };
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'ex-1',
    year: 2026,
    month: 12,
    title: 'Giải đấu nội bộ',
    category: 'Giải đấu',
    amount: 200000,
    spent_at: '2026-12-10',
    note: null,
    bill_image_path: null,
    created_by: null,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    ...overrides,
  };
}

const defaultSettings: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 0,
  updated_at: '2026-01-01T00:00:00Z',
};

describe('isMemberBillableForMonth — new member join-month cutoff', () => {
  it('exempts join month even on day 1 and starts billing in M + 1 across year boundary', () => {
    const newMember = makeMember({
      id: 'm-dec',
      joined_at: '2026-12-01',
    });

    expect(isMemberBillableForMonth(newMember, 2026, 12)).toBe(false);
    expect(isMemberBillableForMonth(newMember, 2027, 1)).toBe(true);
  });

  it('treats Leader, Co-Leader, and QTV equally with regular members for monthly dues', () => {
    const leader = makeMember({
      id: 'm-leader',
      clan_role: 'Leader',
      joined_at: '2026-01-01',
    });
    const qtv = makeMember({
      id: 'm-qtv',
      clan_role: 'QTV',
      joined_at: '2026-01-01',
    });

    expect(isMemberBillableForMonth(leader, 2026, 2)).toBe(true);
    expect(isMemberBillableForMonth(qtv, 2026, 2)).toBe(true);
  });
});

describe('mid-month soft-leave rules', () => {
  it('excludes unpaid leaver immediately from active roster and unpaid report, but keeps visible in matrix if yearEntries exist', () => {
    const unpaidLeaver = makeMember({
      id: 'm-unpaid-leave',
      is_active: false,
      left_at: '2026-12-15',
      active_until: null,
      joined_at: '2026-03-01',
    });

    const entriesWithPastPayment = [
      makeEntry({ member_id: 'm-unpaid-leave', year: 2026, month: 11, amount: 50000 }),
    ];

    expect(isMemberInActiveRoster(unpaidLeaver, new Date('2026-12-20'))).toBe(false);
    expect(isMemberBillableForMonth(unpaidLeaver, 2026, 12)).toBe(false);
    expect(isMemberBillableForMonth(unpaidLeaver, 2027, 1)).toBe(false);
    expect(
      isMemberVisibleInYearMatrix(
        unpaidLeaver,
        2026,
        entriesWithPastPayment,
        new Date('2026-12-20')
      )
    ).toBe(true);
    expect(
      isMemberVisibleInYearMatrix(unpaidLeaver, 2026, [], new Date('2026-12-20'))
    ).toBe(false);
  });

  it('keeps paid leaver in active roster through active_until and auto-archives on next day while preserving fund totals', () => {
    const paidLeaver = makeMember({
      id: 'm-paid-leave',
      clan_role: 'Co-Leader',
      is_active: false,
      left_at: '2026-12-15',
      active_until: '2026-12-31',
      joined_at: '2026-02-01',
    });

    expect(isMemberInActiveRoster(paidLeaver, new Date('2026-12-20'))).toBe(true);
    expect(isMemberInActiveRoster(paidLeaver, new Date('2026-12-31'))).toBe(true);
    expect(isMemberInActiveRoster(paidLeaver, new Date('2027-01-01'))).toBe(false);

    // Still billable/counted for Dec 2026, excluded from Jan 2027
    expect(isMemberBillableForMonth(paidLeaver, 2026, 12)).toBe(true);
    expect(isMemberBillableForMonth(paidLeaver, 2027, 1)).toBe(false);

    const decEntry = makeEntry({
      member_id: 'm-paid-leave',
      year: 2026,
      month: 12,
      amount: 50000,
    });

    // On 2027-01-01, member is archived from active roster, but year 2026 matrix & KPIs keep their payment
    expect(
      isMemberVisibleInYearMatrix(paidLeaver, 2026, [decEntry], new Date('2027-01-01'))
    ).toBe(true);

    const kpisOnJan1 = computeFundSummary({
      members: [paidLeaver],
      yearEntries: [decEntry],
      yearExpenses: [],
      allTimeIncome: 50000,
      allTimeExpense: 0,
      settings: defaultSettings,
      refDate: new Date('2027-01-01'),
    });

    expect(kpisOnJan1.activeMemberCount).toBe(0);
    expect(kpisOnJan1.yearIncome).toBe(50000);
    expect(kpisOnJan1.cumulativeBalance).toBe(50000);
  });
});

describe('computeFundSummary — cross-year cumulative vs year-scoped KPIs', () => {
  it('computes activeMemberCount, activeStaffCount, yearIncome, yearExpense, yearNet, and cumulativeBalance', () => {
    const members: Member[] = [
      makeMember({ id: 'm-1', clan_role: 'Leader', is_active: true }),
      makeMember({ id: 'm-2', clan_role: 'QTV', is_active: true }),
      makeMember({ id: 'm-3', clan_role: 'Thành viên', is_active: true }),
      makeMember({
        id: 'm-4',
        clan_role: 'Co-Leader',
        is_active: false,
        left_at: '2026-12-10',
        active_until: '2026-12-31',
      }),
      makeMember({
        id: 'm-5',
        clan_role: 'Thành viên',
        is_active: false,
        left_at: '2026-12-10',
        active_until: null,
      }),
    ];

    const yearEntries: FundEntry[] = [
      makeEntry({ id: 'e-1', member_id: 'm-1', amount: 600000 }),
      makeEntry({
        id: 'e-2',
        member_id: 'm-2',
        entry_type: 'donation',
        month: null,
        amount: 400000,
      }),
    ];

    const yearExpenses: Expense[] = [
      makeExpense({ id: 'x-1', amount: 150000 }),
      makeExpense({ id: 'x-2', amount: 50000 }),
    ];

    const summary = computeFundSummary({
      members,
      yearEntries,
      yearExpenses,
      allTimeIncome: 3000000,
      allTimeExpense: 700000,
      settings: {
        ...defaultSettings,
        opening_balance: 500000,
      },
      refDate: new Date('2026-12-20'),
    });

    expect(summary.activeMemberCount).toBe(4);
    expect(summary.activeStaffCount).toBe(3);
    expect(summary.yearIncome).toBe(1000000);
    expect(summary.yearExpense).toBe(200000);
    expect(summary.yearNet).toBe(800000);
    expect(summary.cumulativeBalance).toBe(2800000);
  });
});

describe('buildUnpaidQuickReport & formatters', () => {
  it('separates unpaid (0 đ) vs underpaid (< monthlyFee), ignores donations/fines for dues, and formats Messenger & UTF-8 BOM CSV', () => {
    const members: Member[] = [
      makeMember({
        id: 'm-paid',
        ingame_name: '『ACE』Paid',
        game_id: '111',
        facebook_name: 'Paid FB',
        clan_role: 'Leader',
        joined_at: '2026-01-01',
        sort_order: 1,
      }),
      makeMember({
        id: 'm-unpaid',
        ingame_name: '『ACE』ChuaDong',
        game_id: '222',
        facebook_name: 'Chua Dong',
        clan_role: 'Thành viên',
        joined_at: '2026-10-01',
        sort_order: 2,
      }),
      makeMember({
        id: 'm-underpaid',
        ingame_name: '『ACE』DongThieu, "Pro"',
        game_id: '333',
        facebook_name: 'Dong Thieu',
        clan_role: 'QTV',
        joined_at: '2026-11-15',
        sort_order: 3,
      }),
      makeMember({
        id: 'm-new-dec',
        ingame_name: '『ACE』NewDec',
        game_id: '444',
        facebook_name: 'New Dec',
        joined_at: '2026-12-01',
        sort_order: 4,
      }),
      makeMember({
        id: 'm-left-unpaid',
        ingame_name: '『ACE』LeftUnpaid',
        game_id: '555',
        is_active: false,
        left_at: '2026-12-15',
        active_until: null,
        joined_at: '2026-05-01',
        sort_order: 5,
      }),
    ];

    const yearEntries: FundEntry[] = [
      makeEntry({ id: 'f-1', member_id: 'm-paid', year: 2026, month: 12, amount: 50000 }),
      // Donation does NOT count toward monthly dues
      makeEntry({
        id: 'f-2',
        member_id: 'm-unpaid',
        year: 2026,
        entry_type: 'donation',
        month: null,
        amount: 100000,
      }),
      makeEntry({ id: 'f-3', member_id: 'm-underpaid', year: 2026, month: 12, amount: 20000 }),
    ];

    const report = buildUnpaidQuickReport({
      members,
      yearEntries,
      year: 2026,
      month: 12,
      monthlyFee: 50000,
    });

    expect(report.totalBillableCount).toBe(3);
    expect(report.paidCount).toBe(1);
    expect(report.unpaidCount).toBe(2);
    expect(report.zeroPaidCount).toBe(1);
    expect(report.underpaidCount).toBe(1);
    expect(report.collectedAmount).toBe(70000);
    expect(report.totalMissingAmount).toBe(80000);

    expect(report.unpaidMembers).toEqual([
      {
        memberId: 'm-underpaid',
        ingameName: '『ACE』DongThieu, "Pro"',
        gameId: '333',
        facebookName: 'Dong Thieu',
        clanRole: 'QTV',
        paidAmount: 20000,
        missingAmount: 30000,
        status: 'underpaid',
      },
      {
        memberId: 'm-unpaid',
        ingameName: '『ACE』ChuaDong',
        gameId: '222',
        facebookName: 'Chua Dong',
        clanRole: 'Thành viên',
        paidAmount: 0,
        missingAmount: 50000,
        status: 'unpaid',
      },
    ]);

    const messengerText = formatMessengerUnpaidText(report, '20/12/2026');
    expect(messengerText).toContain('CLAN ACE SUN');
    expect(messengerText).toContain('12/2026');
    expect(messengerText).toContain('20/12/2026');
    expect(messengerText).toContain('Chưa đóng');
    expect(messengerText).toContain('Đóng thiếu');
    expect(messengerText).toContain('『ACE』ChuaDong');
    expect(messengerText).toContain('50.000 đ');
    expect(messengerText).toContain('『ACE』DongThieu, "Pro"');
    expect(messengerText).toContain('20.000 đ');
    expect(messengerText).toContain('30.000 đ');

    const csv = buildUnpaidReportCsv(report);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split(/\r?\n/);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Tên Ingame');
    expect(lines[1]).toContain('"『ACE』DongThieu, ""Pro"""');
    expect(lines[1]).toContain('Đóng thiếu');
    expect(lines[1]).toContain('20000');
    expect(lines[1]).toContain('30000');
    expect(lines[2]).toContain('『ACE』ChuaDong');
    expect(lines[2]).toContain('Chưa đóng');
    expect(lines[2]).toContain('50000');
  });

  it('neutralizes CSV formula injection prefixes in text fields while keeping numeric fields unquoted', () => {
    const formulaMembers: Member[] = [
      makeMember({
        id: 'm-eq',
        ingame_name: '=SUM(A1:A2)',
        game_id: '+123456',
        facebook_name: '-cmd|calc',
        joined_at: '2026-01-01',
        sort_order: 1,
      }),
      makeMember({
        id: 'm-at',
        ingame_name: '@HYPERLINK("https://evil.test")',
        game_id: '\t999',
        facebook_name: '\r=1+1',
        joined_at: '2026-01-01',
        sort_order: 2,
      }),
    ];

    const report = buildUnpaidQuickReport({
      members: formulaMembers,
      yearEntries: [],
      year: 2026,
      month: 12,
      monthlyFee: 50000,
    });

    const csv = buildUnpaidReportCsv(report);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("'+123456");
    expect(csv).toContain("'-cmd|calc");
    expect(csv).toContain('"\'@HYPERLINK(""https://evil.test"")"');
    expect(csv).toContain("'\t999");
    expect(csv).toContain('"\'\r=1+1"');
    // Numeric columns (STT, paidAmount, missingAmount) remain plain unquoted numbers
    expect(csv).toContain(',0,50000,Chưa đóng');
  });

  it('formats a clean celebration message when everyone has paid in full', () => {
    const members = [makeMember({ id: 'm-1', joined_at: '2026-01-01' })];
    const entries = [makeEntry({ member_id: 'm-1', year: 2026, month: 12, amount: 50000 })];

    const report = buildUnpaidQuickReport({
      members,
      yearEntries: entries,
      year: 2026,
      month: 12,
      monthlyFee: 50000,
    });

    expect(report.unpaidCount).toBe(0);
    const text = formatMessengerUnpaidText(report, '25/12/2026');
    expect(text).toContain('1/1');
    expect(text).toContain('đã hoàn thành');
  });

  it('sorts members by clan role hierarchy (Leader -> Co-Leader -> QTV -> Chính thức -> Thành viên) regardless of sort_order', () => {
    const unordered = [
      makeMember({ id: 'm-tv', ingame_name: 'ACE_TV', clan_role: 'Thành viên', sort_order: 0 }),
      makeMember({ id: 'm-qtv', ingame_name: 'ACE_QTV', clan_role: 'QTV', sort_order: 4 }),
      makeMember({ id: 'm-ct', ingame_name: 'ACE_CT', clan_role: 'Thành viên chính thức', sort_order: 0 }),
      makeMember({ id: 'm-co2', ingame_name: 'ACE_Co2', clan_role: 'Co-Leader', sort_order: 3 }),
      makeMember({ id: 'm-lead', ingame_name: 'ACE_Leader', clan_role: 'Leader', sort_order: 1 }),
      makeMember({ id: 'm-co1', ingame_name: 'ACE_Co1', clan_role: 'Co-Leader', sort_order: 2 }),
    ];

    const sorted = [...unordered].sort(compareMembersByRoleAndOrder);
    expect(sorted.map((m) => m.id)).toEqual([
      'm-lead',
      'm-co1',
      'm-co2',
      'm-qtv',
      'm-ct',
      'm-tv',
    ]);
  });
});
