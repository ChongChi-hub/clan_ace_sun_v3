import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { AuditLog, ClanSettings, Profile } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();

const mockUpdate = vi.fn();
const mockSelectLogCalls = vi.fn();

let activeProfile: Profile | null = null;
let mockProfiles: Profile[] = [];
let mockAuditLogs: AuditLog[] = [];
let mockSettings: ClanSettings = {
  id: 1,
  monthly_fund_amount: 50000,
  opening_balance: 1500000,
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
      if (idFilter) {
        const found =
          mockProfiles.find((p) => p.id === idFilter.val) ??
          (activeProfile && activeProfile.id === idFilter.val ? activeProfile : null);
        return { data: found, error: null };
      }
      return { data: paginate(mockProfiles), error: null };
    }

    if (table === 'clan_settings') {
      return { data: mockSettings, error: null };
    }

    if (table === 'audit_logs') {
      mockSelectLogCalls(rangeBounds);
      return { data: paginate(mockAuditLogs), error: null };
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
    update: (payload: Record<string, unknown>) => ({
      eq: (col: string, val: unknown) => {
        mockUpdate(table, payload, { col, val });
        let updated: unknown = null;

        if (table === 'profiles' && col === 'id') {
          mockProfiles = mockProfiles.map((p) => {
            if (p.id === val) {
              updated = { ...p, ...payload, updated_at: '2026-04-15T00:00:00Z' };
              return updated as Profile;
            }
            return p;
          });
          if (activeProfile && activeProfile.id === val) {
            activeProfile = { ...activeProfile, ...payload } as Profile;
          }
        } else if (table === 'clan_settings' && col === 'id' && val === 1) {
          mockSettings = {
            ...mockSettings,
            ...payload,
            updated_at: '2026-04-15T00:00:00Z',
          };
          updated = mockSettings;
        }

        const response = Promise.resolve({ data: updated, error: null });
        return {
          select: () => ({
            single: () => response,
            maybeSingle: () => response,
          }),
          then: (
            onFulfilled?: (value: { data: unknown; error: null }) => unknown,
            onRejected?: (reason: unknown) => unknown
          ) => response.then(onFulfilled, onRejected),
        };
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
  },
}));

import { AppRoot } from '../App';
import { AuthProvider } from '../features/auth/AuthContext';
import { ToastProvider } from '../components/ui/Toast';
import { AdminSettingsPage } from '../features/admin/AdminSettingsPage';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-leader',
    username: 'leader_ace',
    display_name: 'Leader Ace',
    role: 'leader',
    status: 'active',
    can_manage_members: true,
    can_create_fund: true,
    can_edit_delete_fund: true,
    can_manage_expenses: true,
    can_manage_ttv: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function makeSession(userId: string): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: `${userId}@acesun.clan`,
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

describe('Audit Logs Viewer & Leader Admin Panel', () => {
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

    const leaderProfile = makeProfile({
      id: 'user-leader',
      username: 'leader_ace',
      display_name: 'Leader Ace',
      role: 'leader',
      status: 'active',
    });

    const qtvProfile = makeProfile({
      id: 'user-qtv',
      username: 'qtv_minh',
      display_name: 'QTV Minh',
      role: 'qtv',
      status: 'active',
      can_manage_members: false,
      can_create_fund: false,
      can_edit_delete_fund: false,
      can_manage_expenses: false,
      can_manage_ttv: false,
    });

    const pendingProfile = makeProfile({
      id: 'user-pending',
      username: 'new_qtv',
      display_name: 'Tân QTV Nam',
      role: 'qtv',
      status: 'pending',
      can_manage_members: false,
      can_create_fund: false,
      can_edit_delete_fund: false,
      can_manage_expenses: false,
      can_manage_ttv: false,
    });

    const coLeaderDisabled = makeProfile({
      id: 'user-disabled',
      username: 'co_binh',
      display_name: 'Co Bình',
      role: 'co_leader',
      status: 'disabled',
      can_manage_members: true,
      can_create_fund: true,
      can_edit_delete_fund: false,
      can_manage_expenses: true,
      can_manage_ttv: false,
    });

    activeProfile = leaderProfile;
    mockProfiles = [leaderProfile, qtvProfile, pendingProfile, coLeaderDisabled];
    mockSettings = {
      id: 1,
      monthly_fund_amount: 50000,
      opening_balance: 1500000,
      updated_at: '2026-01-01T00:00:00Z',
    };

    mockAuditLogs = [
      {
        id: 101,
        actor_id: 'user-leader',
        actor_display: 'Leader Ace (Leader)',
        action: 'Cập nhật phân quyền',
        target_label: 'QTV Minh (@qtv_minh)',
        old_value: { can_create_fund: false },
        new_value: { can_create_fund: true },
        created_at: '2026-04-10T08:30:00Z',
      },
      {
        id: 102,
        actor_id: 'user-qtv',
        actor_display: 'QTV Minh (QTV)',
        action: 'Điền quỹ (Tháng 4)',
        target_label: 'Sun_Kai',
        old_value: null,
        new_value: { amount: 50000, month: 4, year: 2026, entry_type: 'monthly' },
        created_at: '2026-04-11T09:15:00Z',
      },
      {
        id: 103,
        actor_id: 'user-leader',
        actor_display: 'Leader Ace (Leader)',
        action: 'Cập nhật cài đặt quỹ',
        target_label: 'Cấu hình Clan',
        old_value: { monthly_fund_amount: 50000, opening_balance: 1000000 },
        new_value: { monthly_fund_amount: 60000, opening_balance: 1500000 },
        created_at: '2026-04-12T10:00:00Z',
      },
    ];

    mockGetSession.mockImplementation(async () => ({
      data: { session: activeProfile ? makeSession(activeProfile.id) : null },
      error: null,
    }));
    mockOnAuthStateChange.mockReturnValue({
      data: {
        subscription: {
          unsubscribe: vi.fn(),
        },
      },
    });
    mockSignOut.mockResolvedValue({ error: null });
  });

  it('blocks non-leader (qtv and co_leader) on /admin with access-denied message and hides user permissions', async () => {
    activeProfile = makeProfile({
      id: 'user-qtv',
      username: 'qtv_minh',
      display_name: 'QTV Minh',
      role: 'qtv',
      status: 'active',
    });
    window.location.hash = '#/admin';

    render(<AppRoot />);

    expect(await screen.findByText(/Không có quyền truy cập/i)).toBeInTheDocument();
    expect(screen.getByText(/Chỉ Leader mới có quyền/i)).toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByText(/Tân QTV Nam/i)).not.toBeInTheDocument();

    // Direct component check (double-gate) for co_leader
    activeProfile = makeProfile({
      id: 'user-co',
      username: 'co_lan',
      display_name: 'Co Lan',
      role: 'co_leader',
      status: 'active',
    });

    const { unmount } = render(
      <ToastProvider>
        <AuthProvider>
          <AdminSettingsPage />
        </AuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Không có quyền truy cập/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByLabelText(/Mức quỹ tháng mặc định/i)).not.toBeInTheDocument();
    unmount();
  });

  it('allows Leader to toggle can_create_fund switch on a QTV row and updates Supabase + UI state', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/admin';

    render(<AppRoot />);

    expect(await screen.findByText('QTV Minh')).toBeInTheDocument();

    const qtvCard = screen.getByTestId('profile-row-user-qtv');
    const createFundSwitch = within(qtvCard).getByRole('switch', {
      name: /Điền \/ Tạo thu quỹ/i,
    });

    expect(createFundSwitch).toHaveAttribute('aria-checked', 'false');

    await user.click(createFundSwitch);

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'profiles',
        { can_create_fund: true },
        { col: 'id', val: 'user-qtv' }
      );
    });

    await waitFor(() => {
      expect(createFundSwitch).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('allows Leader to filter BQT accounts by status, approve pending accounts, change role, lock self, and update clan settings', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/admin';

    render(<AppRoot />);

    expect(await screen.findByText('Tân QTV Nam')).toBeInTheDocument();

    // Self-demotion & self-disable are locked on Leader row
    const leaderCard = screen.getByTestId('profile-row-user-leader');
    const leaderSwitches = within(leaderCard).getAllByRole('switch');
    for (const sw of leaderSwitches) {
      expect(sw).toBeDisabled();
    }
    expect(within(leaderCard).queryByRole('button', { name: /Khoá tài khoản/i })).toBeDisabled();

    // Filter to pending only
    await user.click(screen.getByRole('button', { name: /Chờ duyệt/i }));
    expect(screen.getByText('Tân QTV Nam')).toBeInTheDocument();
    expect(screen.queryByText('QTV Minh')).not.toBeInTheDocument();

    // Approve pending account
    const pendingCard = screen.getByTestId('profile-row-user-pending');
    await user.click(within(pendingCard).getByRole('button', { name: /^Duyệt$/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'profiles',
        { status: 'active' },
        { col: 'id', val: 'user-pending' }
      );
    });

    // Switch back to all and change QTV Minh role to Co-Leader
    await user.click(screen.getByRole('button', { name: /^Tất cả/i }));
    const qtvCard = await screen.findByTestId('profile-row-user-qtv');
    const roleSelect = within(qtvCard).getByLabelText(/Vai trò của QTV Minh/i);
    await user.selectOptions(roleSelect, 'co_leader');

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'profiles',
        { role: 'co_leader' },
        { col: 'id', val: 'user-qtv' }
      );
    });

    // Update Clan Settings
    const fundInput = screen.getByLabelText(/Mức quỹ tháng mặc định/i);
    const balanceInput = screen.getByLabelText(/Số dư đầu kỳ/i);

    await user.clear(fundInput);
    await user.type(fundInput, '75000');
    await user.clear(balanceInput);
    await user.type(balanceInput, '2000000');

    await user.click(screen.getByRole('button', { name: /Lưu cài đặt quỹ/i }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(
        'clan_settings',
        { monthly_fund_amount: 75000, opening_balance: 2000000 },
        { col: 'id', val: 1 }
      );
    });
  });

  it('validates clan settings monthly_fund_amount > 0 before submitting', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/admin';

    render(<AppRoot />);

    const fundInput = await screen.findByLabelText(/Mức quỹ tháng mặc định/i);
    await waitFor(() => expect(fundInput).toBeEnabled());
    await user.clear(fundInput);
    await user.type(fundInput, '0');
    await user.click(screen.getByRole('button', { name: /Lưu cài đặt quỹ/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/lớn hơn 0/i);
    expect(mockUpdate).not.toHaveBeenCalledWith('clan_settings', expect.anything(), expect.anything());
  });

  it('renders AuditLogsPage with actor_display, action, target_label, Vietnamese diffs, filters, pagination >1000 rows, and zero edit/delete controls', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/logs';

    render(<AppRoot />);

    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('Leader Ace (Leader)').length).toBeGreaterThanOrEqual(1);
    expect(within(table).getByText('QTV Minh (@qtv_minh)')).toBeInTheDocument();
    expect(within(table).getByText('Sun_Kai')).toBeInTheDocument();

    // Vietnamese diff formatting (old_value → new_value)
    expect(table).toHaveTextContent('Tắt → Bật');
    expect(table).toHaveTextContent('50.000 đ → 60.000 đ');
    expect(table).toHaveTextContent('Số tiền: 50.000 đ');

    // Strictly read-only: no edit/delete buttons
    expect(screen.queryByRole('button', { name: /Sửa|Chỉnh sửa|Xoá|Xóa/i })).not.toBeInTheDocument();

    // Filter by actor
    const actorSelect = screen.getByLabelText(/Người thao tác/i);
    await user.selectOptions(actorSelect, 'QTV Minh (QTV)');
    expect(within(screen.getByRole('table')).getByText('Sun_Kai')).toBeInTheDocument();
    expect(screen.queryByText('QTV Minh (@qtv_minh)')).not.toBeInTheDocument();

    // Clear filter and filter by action
    await user.click(screen.getByRole('button', { name: /Xoá bộ lọc/i }));
    const actionSelect = screen.getByLabelText(/Hành động/i);
    await user.selectOptions(actionSelect, 'Cập nhật phân quyền');
    expect(within(screen.getByRole('table')).getByText('QTV Minh (@qtv_minh)')).toBeInTheDocument();
    expect(screen.queryByText('Sun_Kai')).not.toBeInTheDocument();

    // Clear filter and filter by date range
    await user.click(screen.getByRole('button', { name: /Xoá bộ lọc/i }));
    expect(screen.getByText('QTV Minh (@qtv_minh)')).toBeInTheDocument();

    const fromInput = screen.getByLabelText(/Từ ngày/i);
    const toInput = screen.getByLabelText(/Đến ngày/i);
    const dateRangeWrapper = fromInput.closest('div.grid');
    expect(dateRangeWrapper?.className).toContain('lg:col-span-2');
    expect(dateRangeWrapper?.parentElement?.className).toContain('lg:grid-cols-6');
    fireEvent.change(fromInput, { target: { value: '2026-04-12' } });
    fireEvent.change(toInput, { target: { value: '2026-04-12' } });

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('Cấu hình Clan')).toBeInTheDocument();
      expect(screen.queryByText('Sun_Kai')).not.toBeInTheDocument();
    });

    // Search target label
    await user.click(screen.getByRole('button', { name: /Xoá bộ lọc/i }));
    const searchInput = screen.getByPlaceholderText(/Tìm theo đối tượng/i);
    await user.type(searchInput, 'Sun_Kai');

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('Sun_Kai')).toBeInTheDocument();
      expect(screen.queryByText('Cấu hình Clan')).not.toBeInTheDocument();
    });
  });

  it('fetches >1,000 audit log rows cleanly across pages without silent truncation', async () => {
    const user = userEvent.setup();
    const bulkLogs: AuditLog[] = Array.from({ length: 1050 }, (_, idx) => ({
      id: 2000 - idx,
      actor_id: 'user-leader',
      actor_display: 'Leader Ace (Leader)',
      action: 'Cập nhật thành viên',
      target_label: `Member_${String(idx + 1).padStart(4, '0')}`,
      old_value: { sort_order: idx },
      new_value: { sort_order: idx + 1 },
      created_at: '2026-04-12T10:00:00Z',
    }));
    mockAuditLogs = bulkLogs;

    window.location.hash = '#/logs';
    render(<AppRoot />);

    expect(await screen.findByText('Member_0001')).toBeInTheDocument();
    await waitFor(() => {
      expect(mockSelectLogCalls).toHaveBeenCalledWith([0, 999]);
      expect(mockSelectLogCalls).toHaveBeenCalledWith([1000, 1999]);
    });
    expect(screen.getAllByText(/1\.050/).length).toBeGreaterThanOrEqual(1);

    // Client-side pagination over fetched rows works cleanly
    await user.click(screen.getByRole('button', { name: /Sau/i }));
    expect(await screen.findByText('Member_0051')).toBeInTheDocument();
  });
});
