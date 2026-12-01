import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatChatTimestamp, formatPresenceStatus } from '../features/chat/chat-utils';
import { getMessageRoomKey } from '../features/chat/ChatContext';
import { canAccessBranch, getEffectiveBranchScope } from '../features/auth/permissions';

const mockRpc = vi.fn();

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(),
    },
    from: vi.fn(),
  },
}));

import { PublicPortalPage } from '../features/public/PublicPortalPage';

describe('Chat timestamp & presence formatting', () => {
  it('formats chat timestamps as HH:mm within 24h and full Vietnamese weekday+date+time when > 24h', () => {
    const now = new Date(2026, 11, 1, 10, 0, 0); // Tue Dec 01 2026 10:00
    const recent = new Date(2026, 11, 1, 8, 5, 0).toISOString();
    expect(formatChatTimestamp(recent, now)).toBe('08:05');

    const older = new Date(2026, 10, 29, 20, 45, 0).toISOString(); // Sun Nov 29 2026 20:45
    expect(formatChatTimestamp(older, now)).toBe('Chủ nhật, 29/11/2026 20:45');
  });

  it('formats online/offline presence with seconds, minutes, hours, days, and caps at 7 days', () => {
    const now = new Date(2026, 11, 1, 12, 0, 0);
    expect(formatPresenceStatus(true, null, now)).toBe('Đang hoạt động');
    expect(formatPresenceStatus(false, null, now)).toBe('Offline');

    const secAgo = new Date(now.getTime() - 25 * 1000).toISOString();
    expect(formatPresenceStatus(false, secAgo, now)).toBe('Offline vài giây trước');

    const minAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
    expect(formatPresenceStatus(false, minAgo, now)).toBe('Offline 5 phút trước');

    const hourAgo = new Date(now.getTime() - 3 * 3600 * 1000).toISOString();
    expect(formatPresenceStatus(false, hourAgo, now)).toBe('Offline 3 tiếng trước');

    const dayAgo = new Date(now.getTime() - 2 * 86400 * 1000).toISOString();
    expect(formatPresenceStatus(false, dayAgo, now)).toBe('Offline 2 ngày trước');

    const fifteenDaysAgo = new Date(now.getTime() - 15 * 86400 * 1000).toISOString();
    expect(formatPresenceStatus(false, fifteenDaysAgo, now)).toBe('Offline 7 ngày trước');
  });

  it('computes conversation room key for group and 1-1 direct messages', () => {
    expect(
      getMessageRoomKey(
        {
          id: '1',
          sender_id: 'u1',
          sender_name: 'A',
          sender_role: 'leader',
          recipient_id: null,
          content: 'hi',
          created_at: '2026-12-01T00:00:00Z',
        },
        'u1'
      )
    ).toBe('group');

    expect(
      getMessageRoomKey(
        {
          id: '2',
          sender_id: 'u1',
          sender_name: 'A',
          sender_role: 'leader',
          recipient_id: 'u2',
          content: 'dm',
          created_at: '2026-12-01T00:00:00Z',
        },
        'u1'
      )
    ).toBe('u2');

    expect(
      getMessageRoomKey(
        {
          id: '3',
          sender_id: 'u2',
          sender_name: 'B',
          sender_role: 'qtv',
          recipient_id: 'u1',
          content: 'reply',
          created_at: '2026-12-01T00:00:00Z',
        },
        'u1'
      )
    ).toBe('u2');
  });
});

describe('Public Transparency Portal (/public)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRpc.mockResolvedValue({
      data: {
        settings: { monthly_fund_amount: 50000, opening_balance: 100000 },
        members: [
          {
            id: 'm1',
            ingame_name: '『ACE』TỷTỷ',
            clan_role: 'Leader',
            is_active: true,
            joined_at: '2026-01-01',
            status_tags: [],
          },
          {
            id: 'm2',
            ingame_name: '『ACE』Tommm',
            clan_role: 'QTV',
            is_active: true,
            joined_at: '2026-01-01',
            status_tags: [],
          },
        ],
        fund_entries: [
          {
            member_id: 'm1',
            entry_type: 'monthly',
            month: new Date().getMonth() + 1,
            amount: 50000,
          },
        ],
        expenses: [
          {
            id: 'e1',
            month: new Date().getMonth() + 1,
            title: 'Thưởng Custom cuối tuần',
            category: 'Thẻ phòng / Sự kiện',
            amount: 40000,
            spent_at: '2026-11-30',
          },
        ],
        ttv_records: [{ member_id: 'm2', count: 4 }],
      },
      error: null,
    });
  });

  it('loads public report via RPC and filters member fund status by ingame name', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PublicPortalPage />
      </MemoryRouter>
    );

    expect(await screen.findByText(/CỔNG MINH BẠCH CÔNG KHAI/i)).toBeInTheDocument();
    expect(await screen.findByText('Thưởng Custom cuối tuần')).toBeInTheDocument();
    expect(screen.getAllByText('『ACE』TỷTỷ').length).toBeGreaterThan(0);

    const searchInput = screen.getByPlaceholderText(/Nhập tên ingame/i);
    await user.type(searchInput, 'Tommm');

    await waitFor(() => {
      expect(screen.getByText(/Chưa đóng/i)).toBeInTheDocument();
    });
  });
});

describe('Multi-branch permissions', () => {
  const baseProfile = {
    id: 'p1',
    username: 'staff',
    display_name: 'Staff',
    status: 'active' as const,
    can_manage_members: true,
    can_create_fund: true,
    can_edit_delete_fund: true,
    can_manage_expenses: false,
    can_manage_ttv: true,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  };

  it('grants Leader full access across all branches and restricts QTV to their assigned branch', () => {
    const leader = { ...baseProfile, role: 'leader' as const, branch: 'nhanh_1' as const };
    expect(getEffectiveBranchScope(leader)).toBe('all');
    expect(canAccessBranch(leader, 'nhanh_1')).toBe(true);
    expect(canAccessBranch(leader, 'nhanh_2')).toBe(true);

    const qtv2 = { ...baseProfile, role: 'qtv' as const, branch: 'nhanh_2' as const };
    expect(getEffectiveBranchScope(qtv2)).toBe('nhanh_2');
    expect(canAccessBranch(qtv2, 'nhanh_1')).toBe(false);
    expect(canAccessBranch(qtv2, 'nhanh_2')).toBe(true);

    const qtv1 = { ...baseProfile, role: 'qtv' as const, branch: 'nhanh_1' as const };
    expect(getEffectiveBranchScope(qtv1)).toBe('nhanh_1');
    expect(canAccessBranch(qtv1, 'nhanh_1')).toBe(true);
    expect(canAccessBranch(qtv1, 'nhanh_2')).toBe(false);
  });
});
