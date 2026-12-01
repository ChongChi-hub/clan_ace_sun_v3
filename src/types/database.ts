export type UserRole = 'leader' | 'co_leader' | 'qtv';
export type UserStatus = 'pending' | 'active' | 'disabled';
export type ClanBranch = 'nhanh_1' | 'nhanh_2';
export type StaffBranchScope = 'all' | ClanBranch;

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
  branch?: StaffBranchScope;
  can_manage_members: boolean;
  can_create_fund: boolean;
  can_edit_delete_fund: boolean;
  can_manage_expenses: boolean;
  can_manage_ttv: boolean;
  last_seen_at?: string | null;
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
  branch?: ClanBranch;
  recruited_by_member_id: string | null;
  joined_at: string;
  is_active: boolean;
  left_at: string | null;
  active_until: string | null;
  sort_order: number;
  status_tags?: string[];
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

export interface CusTemplate {
  id: string;
  name: string;
  title: string;
  open_time: string;
  start_time: string;
  map_name: string;
  mode: 'SOLO' | 'DUO' | 'SQUAD';
  match_rule: string;
  ban_rule: string;
  penalty_text: string;
  prize1: string;
  prize2: string;
  prize3: string;
  prize_special: string;
  enable_bounty: boolean;
  bounty_target: string;
  bounty_reason: string;
  bounty_contact: string;
  bounty_reward_hint: string;
  reward_contact: string;
  include_rules: boolean;
  rules_text: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CusPenaltyItem {
  member_id: string;
  member_name: string;
  amount: number;
  reason: string;
}

export interface CusEvent {
  id: string;
  event_date: string;
  title: string;
  map_name: string;
  mode: 'SOLO' | 'DUO' | 'SQUAD';
  match_rule: string;
  top1_team: string;
  top2_team: string;
  top3_team: string;
  prize1_amount: number;
  prize2_amount: number;
  prize3_amount: number;
  penalties: CusPenaltyItem[];
  bounty_notes: string | null;
  is_settled: boolean;
  settled_at: string | null;
  settled_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface TtvMonthlySnapshot {
  id: string;
  year: number;
  month: number;
  rank: number;
  member_id: string;
  member_name: string;
  count: number;
  reward_paid: boolean;
  paid_at: string | null;
  archived_by: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  recipient_id?: string | null;
  content: string;
  created_at: string;
}

export interface PublicClanReport {
  settings: {
    monthly_fund_amount: number;
    opening_balance: number;
  } | null;
  members: Array<
    Pick<
      Member,
      'id' | 'ingame_name' | 'clan_role' | 'branch' | 'is_active' | 'joined_at' | 'status_tags'
    >
  >;
  fund_entries: Array<Pick<FundEntry, 'member_id' | 'entry_type' | 'month' | 'amount'>>;
  expenses: Array<Pick<Expense, 'id' | 'month' | 'title' | 'category' | 'amount' | 'spent_at'>>;
  ttv_records: Array<Pick<TtvRecord, 'member_id' | 'count'>>;
}
