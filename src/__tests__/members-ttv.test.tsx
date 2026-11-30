import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { ClanSettings, FundEntry, Member, Profile, TtvRecord } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockRpc = vi.fn();

let activeProfile: Profile | null = null;
let mockMembers: Member[] = [];
let mockFundEntries: FundEntry[] = [];
let mockTtvRecords: TtvRecord[] = [];
let mockTtvUpdateDeferred:
  | ((id: string, resolved: { data: unknown; error: null }) => Promise<{ data: unknown; error: null }>)
  | null = null;
let mockSettings: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 0,
  updated_at: '2026-01-01T00:00:00Z',
};

function createQueryBuilder(table: string) {
  const filters: Array<{ col: string; val: unknown }> = [];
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
      let rows = [...mockFundEntries];
      for (const f of filters) {
        rows = rows.filter((r) => (r as unknown as Record<string, unknown>)[f.col] === f.val);
      }
      return { data: paginate(rows), error: null };
    }
    if (table === 'ttv_records') {
      let rows = [...mockTtvRecords];
      for (const f of filters) {
        rows = rows.filter((r) => (r as unknown as Record<string, unknown>)[f.col] === f.val);
      }
      if (filters.some((f) => f.col === 'member_id') && filters.some((f) => f.col === 'month')) {
        return { data: rows[0] ?? null, error: null };
      }
      return { data: paginate(rows), error: null };
    }
    return { data: [], error: null };
  };

  const builder: Record<string, unknown> = {
    select: () => builder,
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
    select: () => builder,
    insert: (payload: Record<string, unknown>) => {
      mockInsert(table, payload);
      if (table === 'members') {
        const created: Member = {
          id: `mem-new-${mockMembers.length + 1}`,
          ingame_name: String(payload.ingame_name),
          game_id: String(payload.game_id),
          facebook_name: (payload.facebook_name as string | null) ?? null,
          facebook_url: (payload.facebook_url as string | null) ?? null,
          clan_role: (payload.clan_role as Member['clan_role']) ?? 'Thành viên',
          recruited_by_member_id: (payload.recruited_by_member_id as string | null) ?? null,
          joined_at: String(payload.joined_at ?? '2026-04-01'),
          is_active: true,
          left_at: null,
          active_until: null,
          sort_order: Number(payload.sort_order ?? 0),
          created_at: '2026-04-01T00:00:00Z',
          updated_at: '2026-04-01T00:00:00Z',
        };
        mockMembers = [...mockMembers, created];
        return {
          select: () => ({
            single: () => Promise.resolve({ data: created, error: null }),
          }),
        };
      }
      if (table === 'ttv_records') {
        const created: TtvRecord = {
          id: `ttv-new-${mockTtvRecords.length + 1}`,
          member_id: String(payload.member_id),
          year: Number(payload.year),
          month: Number(payload.month),
          count: Number(payload.count ?? 0),
          note: (payload.note as string | null) ?? null,
          updated_by: (payload.updated_by as string | null) ?? null,
          updated_at: '2026-04-01T00:00:00Z',
        };
        mockTtvRecords = [...mockTtvRecords, created];
        return {
          select: () => ({
            single: () => Promise.resolve({ data: created, error: null }),
          }),
        };
      }
      return {
        select: () => ({
          single: () => Promise.resolve({ data: payload, error: null }),
        }),
      };
    },
    update: (payload: Record<string, unknown>) => ({
      eq: (col: string, val: unknown) => {
        mockUpdate(table, payload, { col, val });
        let updated: unknown = null;
        if (table === 'members' && col === 'id') {
          mockMembers = mockMembers.map((m) => {
            if (m.id === val) {
              updated = { ...m, ...payload };
              return updated as Member;
            }
            return m;
          });
        } else if (table === 'ttv_records' && col === 'id') {
          mockTtvRecords = mockTtvRecords.map((r) => {
            if (r.id === val) {
              updated = { ...r, ...payload };
              return updated as TtvRecord;
            }
            return r;
          });
        }
        const resolved = { data: updated, error: null as null };
        return {
          select: () => ({
            single: () =>
              table === 'ttv_records' && mockTtvUpdateDeferred
                ? mockTtvUpdateDeferred(String(val), resolved)
                : Promise.resolve(resolved),
          }),
        };
      },
    }),
    delete: () => ({
      eq: (col: string, val: unknown) => {
        mockDelete(table, { col, val });
        return Promise.resolve({ error: null });
      },
    }),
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
    rpc: (fnName: string, params: Record<string, unknown>) => mockRpc(fnName, params),
  },
}));

import { AppRoot } from '../App';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function getLocalDateIso(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function getCurrentMonthEndIso(date = new Date()): string {
  const end = new Date(Date.UTC(date.getFullYear(), date.getMonth() + 1, 0));
  return `${end.getUTCFullYear()}-${pad2(end.getUTCMonth() + 1)}-${pad2(end.getUTCDate())}`;
}

function getPreviousMonthEndIso(date = new Date()): string {
  const end = new Date(Date.UTC(date.getFullYear(), date.getMonth(), 0));
  return `${end.getUTCFullYear()}-${pad2(end.getUTCMonth() + 1)}-${pad2(end.getUTCDate())}`;
}

function getAppYear(): number {
  return Math.min(2030, Math.max(2026, new Date().getFullYear()));
}

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-1',
    username: 'qtv_minh',
    display_name: 'QTV Minh',
    role: 'qtv',
    status: 'active',
    can_manage_members: true,
    can_create_fund: false,
    can_edit_delete_fund: false,
    can_manage_expenses: false,
    can_manage_ttv: true,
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

describe('Members Soft-Leave Management & Dua Top TTV Leaderboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTtvUpdateDeferred = null;

    const memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
    });

    const now = new Date();
    const appYear = getAppYear();
    const todayIso = getLocalDateIso(now);
    const currentMonthEndIso = getCurrentMonthEndIso(now);
    const previousMonthEndIso = getPreviousMonthEndIso(now);

    activeProfile = makeProfile();
    mockSettings = {
      id: 1,
      monthly_fund_amount: 50000,
      opening_balance: 0,
      updated_at: '2026-01-01T00:00:00Z',
    };

    mockMembers = [
      {
        id: 'mem-1',
        ingame_name: 'ACE_Alpha',
        game_id: '100001',
        facebook_name: 'Alpha FB',
        facebook_url: 'https://facebook.com/alpha',
        clan_role: 'Leader',
        recruited_by_member_id: null,
        joined_at: '2025-12-01',
        is_active: true,
        left_at: null,
        active_until: null,
        sort_order: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'mem-2',
        ingame_name: 'ACE_PendingLeave',
        game_id: '100002',
        facebook_name: 'Pending FB',
        facebook_url: 'javascript:alert(1)',
        clan_role: 'Thành viên',
        recruited_by_member_id: 'mem-1',
        joined_at: '2025-12-10',
        is_active: false,
        left_at: todayIso,
        active_until: currentMonthEndIso,
        sort_order: 2,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'mem-3',
        ingame_name: 'ACE_Archived',
        game_id: '100003',
        facebook_name: 'Archived FB',
        facebook_url: null,
        clan_role: 'Thành viên',
        recruited_by_member_id: 'mem-1',
        joined_at: '2025-11-01',
        is_active: false,
        left_at: previousMonthEndIso,
        active_until: previousMonthEndIso,
        sort_order: 3,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'mem-4',
        ingame_name: 'ACE_Bravo',
        game_id: '100004',
        facebook_name: 'Bravo FB',
        facebook_url: 'https://facebook.com/bravo',
        clan_role: 'QTV',
        recruited_by_member_id: null,
        joined_at: '2025-12-15',
        is_active: true,
        left_at: null,
        active_until: null,
        sort_order: 4,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    mockFundEntries = [
      {
        id: 'fund-1',
        member_id: 'mem-1',
        year: now.getFullYear(),
        entry_type: 'monthly',
        month: now.getMonth() + 1,
        amount: 50000,
        note: null,
        updated_by: 'user-1',
        created_at: '2026-04-01T00:00:00Z',
        updated_at: '2026-04-01T00:00:00Z',
      },
    ];

    mockTtvRecords = [
      {
        id: 'ttv-1',
        member_id: 'mem-1',
        year: appYear,
        month: 1,
        count: 5,
        note: null,
        updated_by: 'user-1',
        updated_at: '2026-01-15T00:00:00Z',
      },
      {
        id: 'ttv-2',
        member_id: 'mem-1',
        year: appYear,
        month: 2,
        count: 3,
        note: null,
        updated_by: 'user-1',
        updated_at: '2026-02-15T00:00:00Z',
      },
      {
        id: 'ttv-3',
        member_id: 'mem-4',
        year: appYear,
        month: 1,
        count: 10,
        note: null,
        updated_by: 'user-1',
        updated_at: '2026-01-20T00:00:00Z',
      },
      {
        id: 'ttv-4',
        member_id: 'mem-2',
        year: appYear,
        month: 2,
        count: 4,
        note: null,
        updated_by: 'user-1',
        updated_at: '2026-02-20T00:00:00Z',
      },
    ];

    mockGetSession.mockResolvedValue({ data: { session: makeSession() } });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSignOut.mockResolvedValue({ error: null });

    mockRpc.mockImplementation(async (fnName: string, params: Record<string, unknown>) => {
      if (fnName === 'soft_leave_member') {
        const targetId = String(params.p_member_id);
        const leftAt = String(params.p_left_at);
        const target = mockMembers.find((m) => m.id === targetId);
        if (!target) {
          return { data: null, error: { message: 'Member not found' } };
        }
        const [y, m] = leftAt.split('-').map(Number);
        const paid = mockFundEntries
          .filter(
            (e) =>
              e.member_id === targetId &&
              e.entry_type === 'monthly' &&
              e.year === y &&
              e.month === m
          )
          .reduce((acc, item) => acc + item.amount, 0);
        const endDate = new Date(Date.UTC(y, m, 0));
        const activeUntil =
          paid >= mockSettings.monthly_fund_amount
            ? `${endDate.getUTCFullYear()}-${pad2(endDate.getUTCMonth() + 1)}-${pad2(endDate.getUTCDate())}`
            : null;
        const updated: Member = {
          ...target,
          is_active: false,
          left_at: leftAt,
          active_until: activeUntil,
        };
        mockMembers = mockMembers.map((item) => (item.id === targetId ? updated : item));
        return { data: updated, error: null };
      }
      return { data: null, error: { message: `Unexpected RPC ${fnName}` } };
    });
  });

  it('splits MembersPage into Đang hoạt động vs Đã rời clan tabs, keeps month-end pending members active with Rời cuối tháng badge, and sanitizes unsafe Facebook URLs', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/members';
    render(<AppRoot />);

    // Active tab shows active members + pending month-end member, NOT archived member
    expect(await screen.findByText('100001')).toBeInTheDocument();
    expect(screen.getAllByText('ACE_Alpha').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ACE_PendingLeave')).toBeInTheDocument();
    expect(screen.getByText('Rời cuối tháng')).toBeInTheDocument();
    expect(screen.queryByText('ACE_Archived')).not.toBeInTheDocument();

    // Pending leave member has no "Báo rời clan" action while waiting for month-end archive
    const pendingRow = screen.getByText('ACE_PendingLeave').closest('tr')!;
    expect(
      within(pendingRow).queryByRole('button', { name: /Báo rời clan/i })
    ).not.toBeInTheDocument();

    // Safe URL rendered as <a>, unsafe javascript: URL never rendered as <a>
    const alphaLink = screen.getByRole('link', { name: /Alpha FB/i });
    expect(alphaLink).toHaveAttribute('href', 'https://facebook.com/alpha');
    expect(screen.queryByRole('link', { name: /Pending FB/i })).not.toBeInTheDocument();
    expect(screen.getByText('Pending FB')).toBeInTheDocument();

    // Switch to Đã rời clan tab
    const leftTab = screen.getByRole('tab', { name: /Đã rời clan/i });
    await user.click(leftTab);

    expect(await screen.findByText('ACE_Archived')).toBeInTheDocument();
    expect(screen.queryByText('100001')).not.toBeInTheDocument();
    expect(screen.queryByText('ACE_PendingLeave')).not.toBeInTheDocument();
  });

  it('submits LeaveClanModal via soft_leave_member RPC without calling delete()', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/members';
    render(<AppRoot />);

    const alphaIdCell = await screen.findByText('100001');
    const alphaRow = alphaIdCell.closest('tr')!;
    const leaveBtn = within(alphaRow).getByRole('button', { name: /Báo rời clan/i });
    await user.click(leaveBtn);

    const dialog = await screen.findByRole('dialog');
    // ACE_Alpha paid current month's fee -> modal explains month-end retention
    expect(within(dialog).getByText(/Đã đóng đủ quỹ tháng/i)).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: /Xác nhận rời clan/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('soft_leave_member', {
        p_member_id: 'mem-1',
        p_left_at: getLocalDateIso(),
      });
    });

    expect(mockDelete).not.toHaveBeenCalled();

    // Since ACE_Alpha paid current month, they stay in Đang hoạt động with Rời cuối tháng badge
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    const updatedRow = screen.getByText('100001').closest('tr')!;
    expect(within(updatedRow).getByText('Rời cuối tháng')).toBeInTheDocument();
  });

  it('explains immediate archiving in LeaveClanModal for unpaid member and moves them to Đã rời clan', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/members';
    render(<AppRoot />);

    const bravoIdCell = await screen.findByText('100004');
    const bravoRow = bravoIdCell.closest('tr')!;
    await user.click(within(bravoRow).getByRole('button', { name: /Báo rời clan/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Chuyển lưu trữ ngay/i)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Xác nhận rời clan/i }));

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('soft_leave_member', {
        p_member_id: 'mem-4',
        p_left_at: getLocalDateIso(),
      });
    });
    expect(mockDelete).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.queryByText('100004')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: /Đã rời clan/i }));
    expect(await screen.findByText('ACE_Bravo')).toBeInTheDocument();
  });

  it('allows adding a new member with a recruiter and auto-incrementing +1 TTV when can_manage_ttv is true', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/members';
    render(<AppRoot />);

    await screen.findByText('100001');
    await user.click(screen.getByRole('button', { name: /Thêm thành viên/i }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Tên Ingame/i), 'ACE_Rook');
    await user.type(within(dialog).getByLabelText(/ID Game/i), '999888');
    await user.selectOptions(within(dialog).getByLabelText(/Người tuyển/i), 'mem-4');

    const ttvCheckbox = within(dialog).getByRole('checkbox', { name: /\+1 điểm/i });
    expect(ttvCheckbox).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: /Lưu thành viên/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'members',
        expect.objectContaining({
          ingame_name: 'ACE_Rook',
          game_id: '999888',
          recruited_by_member_id: 'mem-4',
        })
      );
    });

    const now = new Date();
    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'ttv_records',
        expect.objectContaining({
          member_id: 'mem-4',
          year: now.getFullYear(),
          month: now.getMonth() + 1,
          count: 1,
        })
      );
    });
  });

  it('rejects non-http(s) facebook_url in MemberFormModal', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/members';
    render(<AppRoot />);

    await screen.findByText('100001');
    await user.click(screen.getByRole('button', { name: /Thêm thành viên/i }));

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Tên Ingame/i), 'ACE_TestUrl');
    await user.type(within(dialog).getByLabelText(/ID Game/i), '777666');
    await user.type(within(dialog).getByLabelText(/Link Facebook/i), 'javascript:alert(1)');
    await user.click(within(dialog).getByRole('button', { name: /Lưu thành viên/i }));

    expect(
      await within(dialog).findByText(/Link Facebook phải bắt đầu bằng http:\/\/ hoặc https:\/\//i)
    ).toBeInTheDocument();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it('defaults to current month, ranks Top 3 & table by selected period, and disables +1/-1 buttons when can_manage_ttv is false', async () => {
    const user = userEvent.setup();
    activeProfile = makeProfile({ can_manage_ttv: false });
    window.location.hash = '#/ttv';
    render(<AppRoot />);

    const currentMonth = new Date().getMonth() + 1;
    const periodSelect = (await screen.findByLabelText(/Chọn kỳ xếp hạng/i)) as HTMLSelectElement;
    expect(periodSelect.value).toBe(String(currentMonth));

    // Switch to Month 2 -> ACE_PendingLeave (4 in T2) ranks #1 above ACE_Alpha (3 in T2) in both Podium and Table
    await user.selectOptions(periodSelect, '2');
    const podiumMonth2 = await screen.findByTestId('ttv-podium');
    expect(podiumMonth2.textContent ?? '').toContain('ACE_PendingLeave');
    expect((podiumMonth2.textContent ?? '').indexOf('ACE_PendingLeave')).toBeLessThan(
      (podiumMonth2.textContent ?? '').indexOf('ACE_Alpha')
    );

    const tbodyRowsMonth2 = within(screen.getByRole('table')).getAllByRole('row').slice(1, -1);
    expect(tbodyRowsMonth2[0]).toHaveTextContent('ACE_PendingLeave');
    expect(tbodyRowsMonth2[1]).toHaveTextContent('ACE_Alpha');

    // Switch to full year -> Podium Top 1 = ACE_Bravo (10), Top 2 = ACE_Alpha (8), Top 3 = ACE_PendingLeave (4)
    await user.selectOptions(periodSelect, 'year');
    const podium = await screen.findByTestId('ttv-podium');
    const podiumText = podium.textContent ?? '';
    expect(podiumText).toContain('ACE_Bravo');
    expect(podiumText).toContain('ACE_Alpha');
    expect(podiumText).toContain('ACE_PendingLeave');

    const bravoIdx = podiumText.indexOf('ACE_Bravo');
    const alphaIdx = podiumText.indexOf('ACE_Alpha');
    const pendingIdx = podiumText.indexOf('ACE_PendingLeave');
    expect(bravoIdx).toBeLessThan(alphaIdx);
    expect(alphaIdx).toBeLessThan(pendingIdx);

    // All +1 and -1 buttons must be disabled when can_manage_ttv is false
    const plusButtons = screen.getAllByRole('button', { name: /\+1/i });
    const minusButtons = screen.getAllByRole('button', { name: /-1/i });
    expect(plusButtons.length).toBeGreaterThan(0);
    expect(minusButtons.length).toBeGreaterThan(0);
    for (const btn of plusButtons) {
      expect(btn).toBeDisabled();
    }
    for (const btn of minusButtons) {
      expect(btn).toBeDisabled();
    }
  });

  it('updates TTV score via +1 button when can_manage_ttv is true and re-ranks leaderboard', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/ttv';
    render(<AppRoot />);

    await screen.findByTestId('ttv-podium');

    // ACE_Alpha has T1=5, T2=3 (total 8). Click +1 on T1 -> T1=6, total=9
    const incBtn = screen.getByRole('button', { name: /Tăng \+1 TTV tháng 1 cho ACE_Alpha/i });
    expect(incBtn).toBeEnabled();
    await user.click(incBtn);

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'ttv_records',
        expect.objectContaining({ count: 6 }),
        { col: 'id', val: 'ttv-1' }
      );
    });

    // Switch podium period to Month 2 -> ACE_PendingLeave (4) is Top 1, ACE_Alpha (3) is Top 2
    await user.selectOptions(screen.getByLabelText(/Chọn kỳ xếp hạng Top 3/i), '2');
    const podium = screen.getByTestId('ttv-podium');
    const podiumText = podium.textContent ?? '';
    expect(podiumText).toContain('ACE_PendingLeave');
    expect(podiumText).toContain('ACE_Alpha');
    expect(podiumText.indexOf('ACE_PendingLeave')).toBeLessThan(
      podiumText.indexOf('ACE_Alpha')
    );

    // Direct integer edit on month 3 for ACE_Alpha (currently 0)
    const directEditBtn = screen.getByRole('button', {
      name: /Sửa trực tiếp TTV tháng 3 cho ACE_Alpha/i,
    });
    await user.click(directEditBtn);
    const input = screen.getByLabelText(/Nhập điểm TTV tháng 3 cho ACE_Alpha/i);
    await user.clear(input);
    await user.type(input, '12{Enter}');

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith(
        'ttv_records',
        expect.objectContaining({
          member_id: 'mem-1',
          month: 3,
          count: 12,
        })
      );
    });
  });

  it('preserves a departed recruiter in MemberFormModal when editing a member', async () => {
    const user = userEvent.setup();
    // Make mem-4 (ACE_Bravo) recruited by mem-3 (ACE_Archived, who has left the clan)
    mockMembers = mockMembers.map((m) =>
      m.id === 'mem-4' ? { ...m, recruited_by_member_id: 'mem-3' } : m
    );

    window.location.hash = '#/members';
    render(<AppRoot />);

    const bravoIdCell = await screen.findByText('100004');
    const bravoRow = bravoIdCell.closest('tr')!;
    await user.click(within(bravoRow).getByRole('button', { name: /^Sửa ACE_Bravo/i }));

    const dialog = await screen.findByRole('dialog');
    const recruiterSelect = within(dialog).getByLabelText(/Người tuyển/i) as HTMLSelectElement;
    expect(recruiterSelect.value).toBe('mem-3');
    expect(
      within(recruiterSelect).getByRole('option', {
        name: /ACE_Archived \(100003\) — Đã rời clan/i,
      })
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Lưu thay đổi/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'members',
        expect.objectContaining({
          recruited_by_member_id: 'mem-3',
        }),
        { col: 'id', val: 'mem-4' }
      );
    });
  });

  it('keeps concurrent TTV cell saves independently locked without unlocking early', async () => {
    const user = userEvent.setup();
    const pendingResolvers = new Map<string, () => void>();
    mockTtvUpdateDeferred = (id, resolved) =>
      new Promise((resolve) => {
        pendingResolvers.set(id, () => resolve(resolved));
      });

    window.location.hash = '#/ttv';
    render(<AppRoot />);
    await screen.findByTestId('ttv-podium');

    const alphaPlus = screen.getByRole('button', { name: /Tăng \+1 TTV tháng 1 cho ACE_Alpha/i });
    const alphaMinus = screen.getByRole('button', { name: /Giảm -1 TTV tháng 1 cho ACE_Alpha/i });
    const bravoPlus = screen.getByRole('button', { name: /Tăng \+1 TTV tháng 1 cho ACE_Bravo/i });
    const bravoMinus = screen.getByRole('button', { name: /Giảm -1 TTV tháng 1 cho ACE_Bravo/i });

    // Start save on cell A (ACE_Alpha T1, record ttv-1)
    await user.click(alphaPlus);
    expect(alphaPlus).toBeDisabled();
    expect(alphaMinus).toBeDisabled();
    expect(bravoPlus).toBeEnabled();

    // Start concurrent save on cell B (ACE_Bravo T1, record ttv-3)
    await user.click(bravoPlus);
    expect(bravoPlus).toBeDisabled();
    expect(bravoMinus).toBeDisabled();
    // Cell A MUST still be disabled while both are in flight
    expect(alphaPlus).toBeDisabled();
    expect(alphaMinus).toBeDisabled();

    // Resolve cell A first -> cell A unlocks, cell B remains locked
    pendingResolvers.get('ttv-1')?.();
    await waitFor(() => {
      expect(alphaPlus).toBeEnabled();
    });
    expect(bravoPlus).toBeDisabled();

    // Resolve cell B -> cell B unlocks
    pendingResolvers.get('ttv-3')?.();
    await waitFor(() => {
      expect(bravoPlus).toBeEnabled();
    });
  });
});
