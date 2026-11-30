import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { ClanSettings, Expense, FundEntry, Member, Profile } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockUpsert = vi.fn();

let activeProfile: Profile | null = null;
let mockMembers: Member[] = [];
let mockFundEntries: FundEntry[] = [];
let mockExpenses: Expense[] = [];
let mockSettings: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 500000,
  updated_at: '2026-01-01T00:00:00Z',
};

function createQueryBuilder(table: string) {
  const filters: Array<{ col: string; val: unknown }> = [];
  let selectedCols = '*';
  let rangeBounds: [number, number] | null = null;

  const paginate = <T,>(rows: T[]): T[] => {
    if (!rangeBounds) {
      return rows.slice(0, 1000);
    }
    const [from, to] = rangeBounds;
    const cappedTo = Math.min(to, from + 999);
    return rows.slice(from, cappedTo + 1);
  };

  const resolveRows = () => {
    if (table === 'profiles') {
      const idFilter = filters.find((f) => f.col === 'id');
      if (idFilter && activeProfile && activeProfile.id === idFilter.val) {
        return { data: activeProfile, error: null };
      }
      return { data: null, error: null };
    }
    if (table === 'clan_settings') {
      return { data: mockSettings, error: null };
    }
    if (table === 'members') {
      return { data: paginate(mockMembers), error: null };
    }
    if (table === 'fund_entries') {
      const yearFilter = filters.find((f) => f.col === 'year');
      const rows = yearFilter
        ? mockFundEntries.filter((e) => e.year === yearFilter.val)
        : mockFundEntries;
      const paged = paginate(rows);
      if (selectedCols === 'amount') {
        return { data: paged.map((r) => ({ amount: r.amount })), error: null };
      }
      return { data: paged, error: null };
    }
    if (table === 'expenses') {
      const yearFilter = filters.find((f) => f.col === 'year');
      const rows = yearFilter
        ? mockExpenses.filter((e) => e.year === yearFilter.val)
        : mockExpenses;
      const paged = paginate(rows);
      if (selectedCols === 'amount') {
        return { data: paged.map((r) => ({ amount: r.amount })), error: null };
      }
      return { data: paged, error: null };
    }
    return { data: [], error: null };
  };

  const builder: Record<string, unknown> = {
    select: (cols = '*') => {
      selectedCols = cols;
      return builder;
    },
    eq: (col: string, val: unknown) => {
      filters.push({ col, val });
      return builder;
    },
    order: () => builder,
    range: (from: number, to: number) => {
      rangeBounds = [from, to];
      return builder;
    },
    maybeSingle: () => Promise.resolve(resolveRows()),
    single: () => Promise.resolve(resolveRows()),
    then: (
      onFulfilled?: (value: { data: unknown; error: null }) => unknown,
      onRejected?: (reason: unknown) => unknown
    ) => Promise.resolve(resolveRows()).then(onFulfilled, onRejected),
  };

  return {
    select: (cols = '*') => {
      selectedCols = cols;
      return builder;
    },
    insert: (payload: Record<string, unknown>) => {
      mockInsert(table, payload);
      const created: FundEntry = {
        id: `entry-new-${Date.now()}`,
        member_id: String(payload.member_id),
        year: Number(payload.year),
        entry_type: payload.entry_type as FundEntry['entry_type'],
        month: payload.month === null ? null : Number(payload.month),
        amount: Number(payload.amount),
        note: (payload.note as string | null) ?? null,
        updated_by: (payload.updated_by as string | null) ?? null,
        created_at: '2026-05-10T00:00:00Z',
        updated_at: '2026-05-10T00:00:00Z',
      };
      if (table === 'fund_entries') {
        mockFundEntries = [...mockFundEntries, created];
      }
      return {
        select: () => ({
          single: () => Promise.resolve({ data: created, error: null }),
        }),
      };
    },
    update: (payload: Record<string, unknown>) => ({
      eq: (col: string, val: unknown) => {
        mockUpdate(table, payload, { col, val });
        let updated: FundEntry | null = null;
        if (table === 'fund_entries' && col === 'id') {
          mockFundEntries = mockFundEntries.map((item) => {
            if (item.id === val) {
              updated = { ...item, ...payload } as FundEntry;
              return updated;
            }
            return item;
          });
        }
        return {
          select: () => ({
            single: () => Promise.resolve({ data: updated, error: null }),
          }),
        };
      },
    }),
    delete: () => ({
      eq: (col: string, val: unknown) => {
        mockDelete(table, { col, val });
        if (table === 'fund_entries' && col === 'id') {
          mockFundEntries = mockFundEntries.filter((item) => item.id !== val);
        }
        return Promise.resolve({ error: null });
      },
    }),
    upsert: (payload: unknown) => {
      mockUpsert(table, payload);
      return Promise.resolve({ data: payload, error: null });
    },
  };
}

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      signInWithPassword: (creds: unknown) => mockSignInWithPassword(creds),
      signUp: (payload: unknown) => mockSignUp(payload),
      signOut: () => mockSignOut(),
    },
    from: (table: string) => createQueryBuilder(table),
  },
}));

vi.mock('html-to-image', () => ({
  toPng: vi.fn().mockResolvedValue('data:image/png;base64,fake'),
}));

import { toPng } from 'html-to-image';
import { AppRoot } from '../App';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-1',
    username: 'qtv_minh',
    display_name: 'QTV Minh',
    role: 'qtv',
    status: 'active',
    can_manage_members: false,
    can_create_fund: true,
    can_edit_delete_fund: false,
    can_manage_expenses: false,
    can_manage_ttv: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSession(userId = 'user-1'): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: 'qtv_minh@acesun.clan',
      app_metadata: {},
      user_metadata: {},
      created_at: '2026-01-01T00:00:00Z',
    },
  } as Session;
}

function makeMember(overrides: Partial<Member> & { id: string; ingame_name: string }): Member {
  return {
    game_id: `ID-${overrides.id}`,
    facebook_name: null,
    facebook_url: null,
    clan_role: 'Thành viên',
    recruited_by_member_id: null,
    joined_at: '2026-01-10',
    is_active: true,
    left_at: null,
    active_until: null,
    sort_order: 1,
    created_at: '2026-01-10T00:00:00Z',
    updated_at: '2026-01-10T00:00:00Z',
    ...overrides,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Fund Dashboard & Monthly Matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
    window.location.hash = '#/';
    delete document.documentElement.dataset.theme;

    activeProfile = makeProfile({
      can_create_fund: true,
      can_edit_delete_fund: false,
    });

    mockMembers = [
      makeMember({
        id: 'm1',
        ingame_name: 'AceAlpha',
        game_id: '1001',
        facebook_name: 'Alpha FB',
        facebook_url: 'https://facebook.com/alpha',
        clan_role: 'Leader',
        joined_at: '2025-12-01',
        sort_order: 1,
      }),
      makeMember({
        id: 'm2',
        ingame_name: 'SunBeta',
        game_id: '1002',
        facebook_name: 'Beta FB',
        clan_role: 'Thành viên',
        joined_at: '2026-02-15',
        sort_order: 2,
      }),
    ];

    mockFundEntries = [
      {
        id: 'e1',
        member_id: 'm1',
        year: 2026,
        entry_type: 'monthly',
        month: 3,
        amount: 50000,
        note: 'Đã CK',
        updated_by: 'user-1',
        created_at: '2026-03-02T00:00:00Z',
        updated_at: '2026-03-02T00:00:00Z',
      },
      {
        id: 'e2',
        member_id: 'm2',
        year: 2026,
        entry_type: 'donation',
        month: null,
        amount: 100000,
        note: 'Ủng hộ giải',
        updated_by: 'user-1',
        created_at: '2026-03-05T00:00:00Z',
        updated_at: '2026-03-05T00:00:00Z',
      },
      {
        id: 'e-prev',
        member_id: 'm1',
        year: 2025,
        entry_type: 'monthly',
        month: 12,
        amount: 50000,
        note: null,
        updated_by: 'user-1',
        created_at: '2025-12-05T00:00:00Z',
        updated_at: '2025-12-05T00:00:00Z',
      },
    ];

    mockExpenses = [
      {
        id: 'exp1',
        year: 2026,
        month: 3,
        title: 'Thẻ phòng giải',
        category: 'Thẻ phòng / Sự kiện',
        amount: 40000,
        spent_at: '2026-03-10',
        note: null,
        bill_image_path: null,
        created_by: 'user-1',
        created_at: '2026-03-10T00:00:00Z',
        updated_at: '2026-03-10T00:00:00Z',
      },
    ];

    mockSettings = {
      id: 1,
      monthly_fund_amount: 50000,
      opening_balance: 500000,
      updated_at: '2026-01-01T00:00:00Z',
    };

    mockGetSession.mockResolvedValue({ data: { session: makeSession('user-1') }, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it('renders 5 KPI cards with tabular-nums formatted VND values and year-vs-cumulative math', async () => {
    render(<AppRoot />);

    // Wait for matrix data to load
    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    // 5 KPI card titles
    const kpiSection = screen.getByRole('region', { name: /Chỉ số tổng quan quỹ/i });
    expect(within(kpiSection).getByText(/Thành viên hoạt động/i)).toBeInTheDocument();
    expect(within(kpiSection).getByText(/Tổng Thu/i)).toBeInTheDocument();
    expect(within(kpiSection).getByText(/Tổng Chi/i)).toBeInTheDocument();
    expect(within(kpiSection).getByText(/Chênh lệch năm/i)).toBeInTheDocument();
    expect(within(kpiSection).getByText(/Số dư quỹ hiện có/i)).toBeInTheDocument();

    // yearIncome = 50,000 + 100,000 = 150,000
    // yearExpense = 40,000
    // yearNet = 110,000
    // allTimeIncome = 150,000 + 50,000 (2025) = 200,000
    // cumulativeBalance = 500,000 + 200,000 - 40,000 = 660,000
    expect(within(kpiSection).getByText('150.000 đ')).toBeInTheDocument();
    expect(within(kpiSection).getByText('40.000 đ')).toBeInTheDocument();
    expect(within(kpiSection).getByText('110.000 đ')).toBeInTheDocument();
    expect(within(kpiSection).getByText('660.000 đ')).toBeInTheDocument();

    // Ensure tabular-nums class is applied on formatted VND values
    const incomeEl = within(kpiSection).getByText('150.000 đ');
    expect(incomeEl.className).toMatch(/tabular-nums|font-mono-data/);
  });

  it('enforces split fund permissions: INSERT on empty cell allowed, paid cell read-only without edit permission, DELETE when permitted', async () => {
    const user = userEvent.setup();
    render(<AppRoot />);

    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    // 1. Empty month cell for AceAlpha in T4 -> can_create_fund = true => INSERT enabled + 50.000 đ quick-fill
    const emptyCellBtn = screen.getByRole('button', { name: /Tháng 4 - AceAlpha/i });
    await user.click(emptyCellBtn);

    const dialog = await screen.findByRole('dialog');
    const quickFillBtn = within(dialog).getByRole('button', { name: /50\.000 đ/i });
    await user.click(quickFillBtn);

    const saveBtn = within(dialog).getByRole('button', { name: /Lưu thu quỹ/i });
    expect(saveBtn).toBeEnabled();
    await user.click(saveBtn);

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'fund_entries',
        expect.objectContaining({
          member_id: 'm1',
          year: 2026,
          entry_type: 'monthly',
          month: 4,
          amount: 50000,
        })
      );
    });
    expect(mockUpsert).not.toHaveBeenCalled();

    // 2. Paid month cell for AceAlpha in T3 -> can_edit_delete_fund = false => read-only notice & Save/Delete disabled
    const paidCellBtn = screen.getByRole('button', { name: /Tháng 3 - AceAlpha/i });
    await user.click(paidCellBtn);

    const paidDialog = await screen.findByRole('dialog');
    expect(within(paidDialog).getByText(/không có quyền sửa hoặc xoá/i)).toBeInTheDocument();
    expect(within(paidDialog).getByRole('button', { name: /Lưu thay đổi/i })).toBeDisabled();
    expect(within(paidDialog).getByRole('button', { name: /Xoá ô quỹ/i })).toBeDisabled();
  });

  it('calls deleteMonthlyFundEntry (never upsert 0) when Xoá ô quỹ is clicked with edit/delete permission', async () => {
    const user = userEvent.setup();
    activeProfile = makeProfile({
      can_create_fund: false,
      can_edit_delete_fund: true,
    });

    render(<AppRoot />);
    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    const paidCellBtn = screen.getByRole('button', { name: /Tháng 3 - AceAlpha/i });
    await user.click(paidCellBtn);

    const dialog = await screen.findByRole('dialog');
    const deleteBtn = within(dialog).getByRole('button', { name: /Xoá ô quỹ/i });
    expect(deleteBtn).toBeEnabled();
    await user.click(deleteBtn);

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith('fund_entries', { col: 'id', val: 'e1' });
    });
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('opens QuickReportModal, lists only unpaid/underpaid billable members for selected month, and copies Messenger text', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    render(<AppRoot />);
    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Xuất báo cáo nhanh/i }));

    const dialog = await screen.findByRole('dialog');
    const monthSelect = within(dialog).getByLabelText(/Tháng kiểm tra/i);

    // Select Month 3: AceAlpha paid 50k (excluded from unpaid), SunBeta joined 2026-02-15 so billable & unpaid (included!)
    await user.selectOptions(monthSelect, '3');

    expect(within(dialog).getByText('SunBeta')).toBeInTheDocument();
    expect(within(dialog).queryByText('AceAlpha')).not.toBeInTheDocument();

    // Select Month 2: SunBeta joined 2026-02-15 so NOT billable in Month 2; only AceAlpha is billable & unpaid
    await user.selectOptions(monthSelect, '2');
    expect(within(dialog).getByText('AceAlpha')).toBeInTheDocument();
    expect(within(dialog).queryByText('SunBeta')).not.toBeInTheDocument();

    // Click Copy gửi Messenger
    await user.click(within(dialog).getByRole('button', { name: /Copy gửi Messenger/i }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
    const copiedText = writeTextMock.mock.calls[0][0] as string;
    expect(copiedText).toContain('[CLAN ACE SUN] BÁO CÁO QUỸ THÁNG 2/2026');
    expect(copiedText).toContain('AceAlpha');
    expect(copiedText).not.toContain('SunBeta');

    // Click Tải ảnh PNG & Tải CSV (stub anchor click so jsdom doesn't attempt navigation)
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const createObjUrl = vi.fn().mockReturnValue('blob:mock-csv');
    const revokeObjUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjUrl, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjUrl, configurable: true });

    await user.click(within(dialog).getByRole('button', { name: /Tải ảnh PNG/i }));
    await waitFor(() => {
      expect(toPng).toHaveBeenCalledTimes(1);
    });

    await user.click(within(dialog).getByRole('button', { name: /Tải CSV/i }));
    expect(createObjUrl).toHaveBeenCalledTimes(1);
    expect(revokeObjUrl).toHaveBeenCalledWith('blob:mock-csv');
    expect(clickSpy).toHaveBeenCalledTimes(2);
    clickSpy.mockRestore();
  });

  it('reconciles TỔNG CỘNG row, filters by search query, and enforces split permissions on DonationFineModal', async () => {
    const user = userEvent.setup();
    render(<AppRoot />);

    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    // TỔNG CỘNG footer row reconciles with yearIncome = 150.000 đ
    const table = screen.getByRole('table');
    const tfoot = table.querySelector('tfoot') as HTMLElement;
    expect(within(tfoot).getByText('TỔNG CỘNG')).toBeInTheDocument();
    expect(within(tfoot).getByText('150.000 đ')).toBeInTheDocument();

    // DonationFineModal split permission check for SunBeta (has 100.000 đ donation, canCreate=true, canEditDelete=false)
    const donationBtn = screen.getByRole('button', { name: /Ủng hộ - SunBeta/i });
    await user.click(donationBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Ủng hộ giải')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Sửa giao dịch/i })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: /Xoá giao dịch/i })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: /Thêm ủng hộ clan/i })).toBeEnabled();

    await user.click(within(dialog).getByRole('button', { name: /^Đóng$/i }));

    // Search filters matrix to SunBeta only and updates TỔNG CỘNG (đang lọc)
    const searchInput = screen.getByLabelText(/Tìm kiếm thành viên/i);
    await user.type(searchInput, 'SunBeta');

    await waitFor(() => {
      expect(screen.queryByText('AceAlpha')).not.toBeInTheDocument();
    });
    expect(screen.getByText('SunBeta')).toBeInTheDocument();
    expect(within(tfoot).getByText(/TỔNG CỘNG \(đang lọc\)/i)).toBeInTheDocument();
    expect(within(tfoot).getAllByText('100.000 đ')).toHaveLength(2);
  });

  it('paginates beyond 1,000 rows for all-time totals and blocks unsafe facebook_url protocols', async () => {
    mockSettings = {
      id: 1,
      monthly_fund_amount: 50000,
      opening_balance: 0,
      updated_at: '2026-01-01T00:00:00Z',
    };

    mockMembers = [
      makeMember({
        id: 'm1',
        ingame_name: 'AceAlpha',
        game_id: '1001',
        facebook_name: 'Valid FB',
        facebook_url: 'https://facebook.com/alpha',
        sort_order: 1,
      }),
      makeMember({
        id: 'm2',
        ingame_name: 'UnsafeUser',
        game_id: '1002',
        facebook_name: 'Bad FB',
        facebook_url: 'javascript:alert(1)',
        sort_order: 2,
      }),
    ];

    // 1,050 historical fund entries across 2025 (1,000 đ each => 1,050,000 đ)
    // + 50 expenses in 2025 (1,000 đ each => 50,000 đ) => cumulativeBalance = 1,000,000 đ
    mockFundEntries = Array.from({ length: 1050 }, (_, idx) => ({
      id: `hist-entry-${idx}`,
      member_id: 'm1',
      year: 2025,
      entry_type: 'donation' as const,
      month: null,
      amount: 1000,
      note: null,
      updated_by: 'user-1',
      created_at: '2025-05-01T00:00:00Z',
      updated_at: '2025-05-01T00:00:00Z',
    }));

    mockExpenses = Array.from({ length: 50 }, (_, idx) => ({
      id: `hist-exp-${idx}`,
      year: 2025,
      month: 5,
      title: `Exp ${idx}`,
      category: 'Khác' as const,
      amount: 1000,
      spent_at: '2025-05-01',
      note: null,
      bill_image_path: null,
      created_by: 'user-1',
      created_at: '2025-05-01T00:00:00Z',
      updated_at: '2025-05-01T00:00:00Z',
    }));

    render(<AppRoot />);

    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();
    expect(screen.getByText('UnsafeUser')).toBeInTheDocument();

    // All-time cumulative balance includes all 1,050 entries (not truncated at 1,000)
    const kpiSection = screen.getByRole('region', { name: /Chỉ số tổng quan quỹ/i });
    expect(within(kpiSection).getByText('1.000.000 đ')).toBeInTheDocument();

    // Valid https link renders as <a>, whereas javascript:alert(1) renders as plain text only
    const validLink = screen.getByRole('link', { name: /Valid FB/i });
    expect(validLink).toHaveAttribute('href', 'https://facebook.com/alpha');
    expect(screen.queryByRole('link', { name: /Bad FB/i })).not.toBeInTheDocument();
    expect(screen.getByText('Bad FB')).toBeInTheDocument();
  });

  it('rejects fractional amounts rounding to 0 (e.g. "0.4") in FundCellModal and DonationFineModal', async () => {
    const user = userEvent.setup();
    activeProfile = makeProfile({
      can_create_fund: true,
      can_edit_delete_fund: true,
    });

    render(<AppRoot />);
    expect(await screen.findByText('AceAlpha')).toBeInTheDocument();

    // 1. FundCellModal (new monthly cell)
    await user.click(screen.getByRole('button', { name: /Tháng 4 - AceAlpha/i }));
    const cellDialog = await screen.findByRole('dialog');
    const cellAmountInput = within(cellDialog).getByLabelText(/Số tiền \(VNĐ\)/i);
    await user.clear(cellAmountInput);
    await user.type(cellAmountInput, '0.4');
    await user.click(within(cellDialog).getByRole('button', { name: /Lưu thu quỹ/i }));

    expect(await within(cellDialog).findByRole('alert')).toHaveTextContent(/lớn hơn 0 đ/i);
    expect(mockInsert).not.toHaveBeenCalled();

    // FundCellModal (existing monthly cell edit)
    await user.click(within(cellDialog).getByRole('button', { name: /^Đóng$/i }));
    await user.click(screen.getByRole('button', { name: /Tháng 3 - AceAlpha/i }));
    const editCellDialog = await screen.findByRole('dialog');
    const editCellAmountInput = within(editCellDialog).getByLabelText(/Số tiền \(VNĐ\)/i);
    await user.clear(editCellAmountInput);
    await user.type(editCellAmountInput, '0.4');
    await user.click(within(editCellDialog).getByRole('button', { name: /Lưu thay đổi/i }));

    expect(await within(editCellDialog).findByRole('alert')).toHaveTextContent(/lớn hơn 0 đ/i);
    expect(mockUpdate).not.toHaveBeenCalled();
    await user.click(within(editCellDialog).getByRole('button', { name: /^Đóng$/i }));

    // 2. DonationFineModal (add & inline edit)
    await user.click(screen.getByRole('button', { name: /Ủng hộ - SunBeta/i }));
    const donationDialog = await screen.findByRole('dialog');
    const addDonationInput = within(donationDialog).getByLabelText(/Số tiền \(VNĐ\)/i);
    await user.clear(addDonationInput);
    await user.type(addDonationInput, '0.4');
    await user.click(within(donationDialog).getByRole('button', { name: /Thêm ủng hộ clan/i }));

    expect(await within(donationDialog).findByRole('alert')).toHaveTextContent(/lớn hơn 0 đ/i);
    expect(mockInsert).not.toHaveBeenCalled();

    await user.click(within(donationDialog).getByRole('button', { name: /Sửa giao dịch/i }));
    const editDonationInput = within(donationDialog).getByLabelText(/^Số tiền$/i);
    await user.clear(editDonationInput);
    await user.type(editDonationInput, '0.4');
    await user.click(within(donationDialog).getByRole('button', { name: /Lưu sửa giao dịch/i }));

    expect(await within(donationDialog).findByRole('alert')).toHaveTextContent(/lớn hơn 0 đ/i);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
