export type UserRole = 'leader' | 'co_leader' | 'qtv';
export type UserStatus = 'pending' | 'active' | 'disabled';

export type ClanRole =
  | 'Leader'
  | 'Co-Leader'
  | 'QTV'
  | 'Thành viên chính thức'
  | 'Thành viên';

export type EntryType = 'monthly' | 'donation' | 'fine';

export type ExpenseCategory =
  | 'Giải đấu'
  | 'Thưởng Đua Top TTV'
  | 'Thẻ phòng / Sự kiện'
  | 'Khác';

export type PermissionKey =
  | 'can_manage_members'
  | 'can_create_fund'
  | 'can_edit_delete_fund'
  | 'can_manage_expenses'
  | 'can_manage_ttv';

export interface ClanSettings {
  id: number;
  monthly_fund_amount: number;
  opening_balance: number;
  updated_at: string;
}

export interface Profile {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  status: UserStatus;
  can_manage_members: boolean;
  can_create_fund: boolean;
  can_edit_delete_fund: boolean;
  can_manage_expenses: boolean;
  can_manage_ttv: boolean;
  created_at: string;
  updated_at: string;
}

export interface Member {
  id: string;
  ingame_name: string;
  game_id: string;
  facebook_name: string | null;
  facebook_url: string | null;
  clan_role: ClanRole;
  recruited_by_member_id: string | null;
  joined_at: string;
  is_active: boolean;
  left_at: string | null;
  active_until: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface FundEntry {
  id: string;
  member_id: string;
  year: number;
  entry_type: EntryType;
  month: number | null;
  amount: number;
  note: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Expense {
  id: string;
  year: number;
  month: number;
  title: string;
  category: ExpenseCategory;
  amount: number;
  spent_at: string;
  note: string | null;
  bill_image_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TtvRecord {
  id: string;
  member_id: string;
  year: number;
  month: number;
  count: number;
  note: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface AuditLog {
  id: number;
  actor_id: string | null;
  actor_display: string;
  action: string;
  target_label: string | null;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}
