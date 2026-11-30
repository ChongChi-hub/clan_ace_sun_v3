import type { BadgeVariant } from '../../components/ui/Badge';
import type { ExpenseCategory } from '../../types/database';

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  'Giải đấu',
  'Thưởng Đua Top TTV',
  'Thẻ phòng / Sự kiện',
  'Khác',
] as const;

export const CATEGORY_STYLE_MAP: Record<
  ExpenseCategory,
  { color: string; badgeVariant: BadgeVariant; shortCode: string }
> = {
  'Giải đấu': {
    color: 'var(--brand-amber)',
    badgeVariant: 'warning',
    shortCode: 'GĐ',
  },
  'Thưởng Đua Top TTV': {
    color: 'var(--brand-cobalt)',
    badgeVariant: 'cobalt',
    shortCode: 'TTV',
  },
  'Thẻ phòng / Sự kiện': {
    color: 'var(--status-paid)',
    badgeVariant: 'success',
    shortCode: 'SK',
  },
  Khác: {
    color: 'var(--text-muted)',
    badgeVariant: 'neutral',
    shortCode: 'KH',
  },
};

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

/** Parses `YYYY-MM-DD` into `{ year, month }` (1–12), or returns null if invalid. */
export function parseExpenseDate(dateStr: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month };
}

export function getDefaultSpentAtForYear(year: number): string {
  const now = new Date();
  if (now.getFullYear() === year) {
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  }
  return `${year}-01-01`;
}
