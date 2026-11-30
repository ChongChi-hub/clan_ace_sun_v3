import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import type { Profile } from '../types/database';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignOut = vi.fn();
const mockMaybeSingle = vi.fn();

let activeProfile: Profile | null = null;

function createMemoryStorage(): Storage {
  let store = new Map<string, string>();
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
      store.set(key, value);
    },
  };
}

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: () => mockSignOut(),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => mockMaybeSingle(),
        }),
      }),
    }),
  },
}));

import { AppRoot } from '../App';
import {
  buildCusAnnouncementText,
  formatVietnameseWeekdayDate,
  getDefaultCusForm,
} from '../features/cus/cus-formatter';

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 'user-qtv-1',
    username: 'ngoctram',
    display_name: '『ACE』Mieebae',
    role: 'qtv',
    status: 'active',
    can_manage_members: false,
    can_create_fund: false,
    can_edit_delete_fund: false,
    can_manage_expenses: false,
    can_manage_ttv: false,
    created_at: '2026-11-30T00:00:00Z',
    updated_at: '2026-11-30T00:00:00Z',
    ...overrides,
  };
}

function makeSession(userId = 'user-qtv-1'): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-11-30T00:00:00Z',
    },
  };
}

describe('Thông báo CUS generator & sidebar navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.location.hash = '#/cus';

    const memoryStorage = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', {
      value: memoryStorage,
      configurable: true,
    });

    activeProfile = makeProfile({ role: 'qtv', status: 'active' });
    mockGetSession.mockResolvedValue({
      data: { session: makeSession(activeProfile.id) },
      error: null,
    });
    mockMaybeSingle.mockResolvedValue({ data: activeProfile, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSignOut.mockResolvedValue({ error: null });
  });

  it('formats Vietnamese weekday + DD/MM date and computes upcoming Sunday default', () => {
    // 2026-12-01 is Tuesday -> upcoming Sunday is 2026-12-06
    const form = getDefaultCusForm(new Date(Date.UTC(2026, 11, 1)));
    expect(form.eventDate).toBe('2026-12-06');
    expect(formatVietnameseWeekdayDate('2026-12-06')).toBe('Chủ nhật (Ngày 06/12)');

    const text = buildCusAnnouncementText(form);
    expect(text).toContain('THÔNG BÁO CUSTOM GIAO LƯU CUỐI TUẦN');
    expect(text).toContain('Miramar (M)');
    expect(text).toContain('DUO (Team 2 người)');
    expect(text).toContain('200.000đ');
    expect(text).toContain('Giải Nhất: 160');
    expect(text).toContain('QUY ĐỊNH THAM GIA CUS');
  });

  it('shows Thông báo CUS link in sidebar for QTV/Co-Leader/Leader and updates preview + copies to clipboard', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<AppRoot />);

    const nav = await screen.findByRole('navigation', { name: /Điều hướng chính/i });
    expect(within(nav).getByRole('link', { name: /Thông báo CUS/i })).toBeInTheDocument();

    const preview = (await screen.findByLabelText(/Nội dung thông báo xem trước/i)) as HTMLTextAreaElement;
    expect(preview.value).toContain('Miramar (M)');
    expect(preview.value).toContain('vô Box Thông Báo lấy ID nhé');

    // Change Map via quick preset button & Mode to SQUAD & fill Room ID
    expect(screen.getByRole('button', { name: 'Livik (L)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nusa (N)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Karakin (K)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Livik (L)' }));
    expect(preview.value).toContain('Livik (L)');

    await user.click(screen.getByRole('button', { name: 'Erangel (E)' }));
    await user.selectOptions(screen.getByLabelText(/Chế độ chơi/i), 'SQUAD');
    await user.type(screen.getByLabelText(/ID Phòng/i), '884422');
    await user.type(screen.getByLabelText(/Mật khẩu phòng/i), 'acesun');

    expect(preview.value).toContain('Erangel (E)');
    expect(preview.value).toContain('SQUAD (Team 4 người)');
    expect(preview.value).toContain('884422');
    expect(preview.value).toContain('acesun');
    expect(preview.value).toContain('4 thành viên trong team Squad');

    // Toggle off "Treo đầu"
    const bountySwitch = screen.getByRole('switch', { name: /Tiết mục Treo đầu/i });
    await user.click(bountySwitch);
    expect(preview.value).not.toContain('TREO ĐẦU');

    // Copy to clipboard
    await user.click(screen.getByRole('button', { name: /^Copy thông báo$/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });
    expect(writeText.mock.calls[0][0]).toContain('Erangel (E)');
    expect(writeText.mock.calls[0][0]).toContain('884422');
  });
});
