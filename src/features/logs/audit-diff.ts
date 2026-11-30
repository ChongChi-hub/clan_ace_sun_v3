import { formatVnd } from '../../lib/format';
import type { AuditLog } from '../../types/database';

export interface FormattedDiffEntry {
  key: string;
  label: string;
  oldText: string | null;
  newText: string | null;
}

const IGNORED_KEYS = new Set(['id', 'created_at', 'updated_at', 'updated_by', 'created_by']);

const FIELD_LABELS: Record<string, string> = {
  amount: 'Số tiền',
  monthly_fund_amount: 'Mức quỹ tháng',
  opening_balance: 'Số dư đầu kỳ',
  ingame_name: 'Tên ingame',
  game_id: 'ID game',
  facebook_name: 'Facebook',
  facebook_url: 'Link Facebook',
  clan_role: 'Chức vụ Clan',
  recruited_by_member_id: 'Người tuyển (ID)',
  joined_at: 'Ngày gia nhập',
  is_active: 'Trạng thái hoạt động',
  left_at: 'Ngày rời clan',
  active_until: 'Hiệu lực hết ngày',
  sort_order: 'Thứ tự',
  username: 'Tên đăng nhập',
  display_name: 'Tên hiển thị',
  role: 'Vai trò BQT',
  status: 'Trạng thái tài khoản',
  can_manage_members: 'Quyền Thành viên',
  can_create_fund: 'Quyền Tạo thu quỹ',
  can_edit_delete_fund: 'Quyền Sửa/Xoá quỹ',
  can_manage_expenses: 'Quyền Chi quỹ',
  can_manage_ttv: 'Quyền Đua Top TTV',
  member_id: 'Thành viên (ID)',
  year: 'Năm',
  month: 'Tháng',
  entry_type: 'Loại thu',
  title: 'Nội dung chi',
  category: 'Hạng mục',
  spent_at: 'Ngày chi',
  bill_image_path: 'Ảnh bill',
  count: 'Số TTV tuyển được',
  note: 'Ghi chú',
};

const VND_FIELDS = new Set(['amount', 'monthly_fund_amount', 'opening_balance']);

const ENUM_VALUE_LABELS: Record<string, Record<string, string>> = {
  role: {
    leader: 'Leader',
    co_leader: 'Co-Leader',
    qtv: 'QTV',
  },
  status: {
    pending: 'Chờ duyệt',
    active: 'Đang hoạt động',
    disabled: 'Đã khoá',
  },
  entry_type: {
    monthly: 'Quỹ tháng',
    donation: 'Ủng hộ',
    fine: 'Tiền phạt',
  },
};

function areValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

/** Formats a single audit log field value into readable Vietnamese text. */
export function formatAuditFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return 'Trống';
  }

  if (key === 'bill_image_path') {
    return typeof value === 'string' && value.trim() ? 'Có ảnh bill' : 'Không có';
  }

  if (typeof value === 'boolean') {
    if (key === 'is_active') {
      return value ? 'Đang hoạt động' : 'Đã rời clan';
    }
    return value ? 'Bật' : 'Tắt';
  }

  if (typeof value === 'number') {
    if (VND_FIELDS.has(key)) {
      return formatVnd(value);
    }
    if (key === 'month') {
      return `Tháng ${value}`;
    }
    if (key === 'year') {
      return String(value);
    }
    return new Intl.NumberFormat('vi-VN').format(value);
  }

  if (typeof value === 'string') {
    const enumMap = ENUM_VALUE_LABELS[key];
    if (enumMap && value in enumMap) {
      return enumMap[value];
    }
    return value;
  }

  return JSON.stringify(value);
}

/** Converts an `AuditLog` `old_value` / `new_value` pair into structured Vietnamese diff entries. */
export function buildAuditDiffEntries(log: AuditLog): FormattedDiffEntry[] {
  const oldObj = log.old_value ?? null;
  const newObj = log.new_value ?? null;

  if (oldObj && newObj) {
    const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)])).filter(
      (k) => !IGNORED_KEYS.has(k)
    );
    const diffs: FormattedDiffEntry[] = [];
    for (const key of keys) {
      if (!areValuesEqual(oldObj[key], newObj[key])) {
        diffs.push({
          key,
          label: FIELD_LABELS[key] ?? key,
          oldText: formatAuditFieldValue(key, oldObj[key]),
          newText: formatAuditFieldValue(key, newObj[key]),
        });
      }
    }
    return diffs;
  }

  if (newObj) {
    return Object.keys(newObj)
      .filter((k) => !IGNORED_KEYS.has(k) && newObj[k] !== null && newObj[k] !== undefined && newObj[k] !== '')
      .map((key) => ({
        key,
        label: FIELD_LABELS[key] ?? key,
        oldText: null,
        newText: formatAuditFieldValue(key, newObj[key]),
      }));
  }

  if (oldObj) {
    return Object.keys(oldObj)
      .filter((k) => !IGNORED_KEYS.has(k) && oldObj[k] !== null && oldObj[k] !== undefined && oldObj[k] !== '')
      .map((key) => ({
        key,
        label: FIELD_LABELS[key] ?? key,
        oldText: formatAuditFieldValue(key, oldObj[key]),
        newText: 'Đã xoá',
      }));
  }

  return [];
}

/** Returns local `YYYY-MM-DD` date string for consistent UI display & date-range filtering. */
export function toLocalDateKey(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Formats an ISO timestamp for readable Vietnamese display (`dd/mm/yyyy HH:mm`). */
export function formatAuditTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(parsed);
}
