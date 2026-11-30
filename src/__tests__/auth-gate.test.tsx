import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { PermissionKey, Profile } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignOut = vi.fn();
const mockMaybeSingle = vi.fn();
const mockEq = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
const mockSelect = vi.fn(() => ({ eq: mockEq }));
const mockFrom = vi.fn((_table: string) => ({ select: mockSelect }));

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
    from: (table: string) => mockFrom(table),
  },
}));

import { AppRoot } from '../App';
import { hasPermission } from '../features/auth/permissions';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-1',
    username: 'qtv_minh',
    display_name: 'QTV Minh',
    role: 'qtv',
    status: 'active',
    can_manage_members: false,
    can_create_fund: false,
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

describe('Auth gate & permissions', () => {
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

    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: {
        subscription: {
          unsubscribe: vi.fn(),
        },
      },
    });
    mockSignInWithPassword.mockResolvedValue({ data: { session: null, user: null }, error: null });
    mockSignUp.mockResolvedValue({ data: { session: null, user: null }, error: null });
    mockSignOut.mockResolvedValue({ error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
  });

  it('redirects unauthenticated user from protected route to Login screen with Tên đăng nhập & Mật khẩu form and no public signup', async () => {
    render(<AppRoot />);

    expect(await screen.findByLabelText(/Tên đăng nhập/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mật khẩu$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Đăng nhập$/i })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Đăng ký/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đăng ký/i })).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/login');
  });

  it('shows inline validation error for invalid username without calling signInWithPassword', async () => {
    const user = userEvent.setup();
    render(<AppRoot />);

    const usernameInput = await screen.findByLabelText(/Tên đăng nhập/i);
    const passwordInput = screen.getByLabelText(/^Mật khẩu$/i);

    await user.type(usernameInput, 'bad user!');
    await user.type(passwordInput, 'secret123');
    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/chữ thường, số/i);
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
  });

  it('normalizes valid username to synthetic email when calling signInWithPassword', async () => {
    const user = userEvent.setup();
    const activeProfile = makeProfile({ role: 'qtv', status: 'active' });
    const session = makeSession(activeProfile.id);

    mockSignInWithPassword.mockResolvedValue({ data: { session, user: session.user }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: activeProfile, error: null });

    render(<AppRoot />);

    await user.type(await screen.findByLabelText(/Tên đăng nhập/i), '  QTV_Minh ');
    await user.type(screen.getByLabelText(/^Mật khẩu$/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: 'qtv_minh@acesun.clan',
        password: 'secret123',
      });
    });
  });

  it('does not flash PendingApprovalView while profile fetch is still resolving during sign-in', async () => {
    const user = userEvent.setup();
    const activeProfile = makeProfile({ role: 'leader', status: 'active', display_name: 'Leader Sun' });
    const session = makeSession(activeProfile.id);

    let resolveProfile!: (value: { data: Profile | null; error: null }) => void;
    const pendingProfilePromise = new Promise<{ data: Profile | null; error: null }>((resolve) => {
      resolveProfile = resolve;
    });

    mockSignInWithPassword.mockResolvedValue({ data: { session, user: session.user }, error: null });
    mockMaybeSingle.mockReturnValue(pendingProfilePromise);

    render(<AppRoot />);

    await user.type(await screen.findByLabelText(/Tên đăng nhập/i), 'leader_sun');
    await user.type(screen.getByLabelText(/^Mật khẩu$/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /^Đăng nhập$/i }));

    await waitFor(() => {
      expect(mockSignInWithPassword).toHaveBeenCalledTimes(1);
    });

    // While profile fetch is still pending, PendingApprovalView must NOT flash
    expect(screen.queryByText(/Chưa đồng bộ hồ sơ BQT/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/chờ Leader duyệt/i)).not.toBeInTheDocument();

    // Once profile resolves as active, navigate straight into AppShell
    resolveProfile({ data: activeProfile, error: null });
    expect(await screen.findByRole('navigation', { name: /Điều hướng chính/i })).toBeInTheDocument();
  });

  it('shows PendingApprovalView for pending user and does NOT render clan navigation or fund data', async () => {
    const pendingProfile = makeProfile({ status: 'pending', username: 'new_qtv', display_name: 'New QTV' });
    mockGetSession.mockResolvedValue({ data: { session: makeSession(pendingProfile.id) }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: pendingProfile, error: null });

    render(<AppRoot />);

    expect(await screen.findByRole('heading', { name: /Tài khoản đang chờ Leader duyệt/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Tổng quan & Thu quỹ/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Chi quỹ & Bill/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Thành viên/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Phân quyền & Cài đặt/i })).not.toBeInTheDocument();
  });

  it('shows PendingApprovalView for disabled user and does NOT render clan navigation', async () => {
    const disabledProfile = makeProfile({ status: 'disabled', username: 'old_qtv', display_name: 'Old QTV' });
    mockGetSession.mockResolvedValue({ data: { session: makeSession(disabledProfile.id) }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: disabledProfile, error: null });

    render(<AppRoot />);

    expect(await screen.findByRole('heading', { name: /Tài khoản đã bị vô hiệu hóa/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Tổng quan & Thu quỹ/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Nhật ký Log/i })).not.toBeInTheDocument();
  });

  it('evaluates hasPermission accurately for qtv, pending, disabled, and leader profiles', () => {
    const allPerms: PermissionKey[] = [
      'can_manage_members',
      'can_create_fund',
      'can_edit_delete_fund',
      'can_manage_expenses',
      'can_manage_ttv',
    ];

    expect(hasPermission(null, 'can_create_fund')).toBe(false);

    const qtvWithFund = makeProfile({ role: 'qtv', status: 'active', can_create_fund: true });
    expect(hasPermission(qtvWithFund, 'can_create_fund')).toBe(true);
    expect(hasPermission(qtvWithFund, 'can_manage_members')).toBe(false);

    const pendingQtv = makeProfile({ role: 'qtv', status: 'pending', can_create_fund: true });
    expect(hasPermission(pendingQtv, 'can_create_fund')).toBe(false);

    const activeLeader = makeProfile({ role: 'leader', status: 'active' });
    for (const perm of allPerms) {
      expect(hasPermission(activeLeader, perm)).toBe(true);
    }

    const disabledLeader = makeProfile({ role: 'leader', status: 'disabled' });
    for (const perm of allPerms) {
      expect(hasPermission(disabledLeader, perm)).toBe(false);
    }
  });

  it('hides /admin link and blocks /admin route for non-leader active users', async () => {
    const qtvProfile = makeProfile({ role: 'qtv', status: 'active' });
    mockGetSession.mockResolvedValue({ data: { session: makeSession(qtvProfile.id) }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: qtvProfile, error: null });
    window.location.hash = '#/admin';

    render(<AppRoot />);

    const nav = await screen.findByRole('navigation', { name: /Điều hướng chính/i });
    expect(within(nav).getByRole('link', { name: /Tổng quan & Thu quỹ/i })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: /Phân quyền & Cài đặt/i })).not.toBeInTheDocument();
    expect(await screen.findByText(/Không có quyền truy cập/i)).toBeInTheDocument();
  });

  it('renders /admin link for active leader and toggles theme & year in AppShell', async () => {
    const user = userEvent.setup();
    const leaderProfile = makeProfile({ role: 'leader', status: 'active', display_name: 'Leader Sun' });
    mockGetSession.mockResolvedValue({ data: { session: makeSession(leaderProfile.id) }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: leaderProfile, error: null });

    render(<AppRoot />);

    const nav = await screen.findByRole('navigation', { name: /Điều hướng chính/i });
    expect(within(nav).getByRole('link', { name: /Phân quyền & Cài đặt/i })).toBeInTheDocument();

    const yearSelect = screen.getByLabelText(/Chọn năm/i);
    await user.selectOptions(yearSelect, '2027');
    expect((yearSelect as HTMLSelectElement).value).toBe('2027');

    const themeButton = screen.getByRole('button', { name: /Chuyển giao diện/i });
    expect(document.documentElement.dataset.theme).toBe('dark');
    await user.click(themeButton);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('clan-ace-sun-theme')).toBe('light');
  });

  it('displays a live clock with time and date next to the year selector', async () => {
    const leaderProfile = makeProfile({ role: 'leader', status: 'active', display_name: 'Leader Sun' });
    mockGetSession.mockResolvedValue({ data: { session: makeSession(leaderProfile.id) }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: leaderProfile, error: null });

    render(<AppRoot />);

    const clock = await screen.findByTestId('header-clock');
    expect(clock).toHaveTextContent(/\d{2}:\d{2}:\d{2}/);
    expect(clock).toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
  });
});
