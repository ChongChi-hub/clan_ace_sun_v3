const USERNAME_PATTERN = /^[a-z0-9_.-]{3,24}$/;

export interface NormalizedUsernameResult {
  valid: boolean;
  value: string;
  error?: string;
}

export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) {
    return '0 đ';
  }
  const safeAmount = Math.round(amount) || 0;
  return `${new Intl.NumberFormat('vi-VN').format(safeAmount)} đ`;
}

export function normalizeUsername(raw: string): NormalizedUsernameResult {
  const value = raw.trim().toLowerCase();

  if (!value) {
    return {
      valid: false,
      value,
      error: 'Vui lòng nhập tên đăng nhập.',
    };
  }

  if (value.length < 3 || value.length > 24) {
    return {
      valid: false,
      value,
      error: 'Tên đăng nhập phải từ 3 đến 24 ký tự.',
    };
  }

  if (!USERNAME_PATTERN.test(value)) {
    return {
      valid: false,
      value,
      error:
        'Tên đăng nhập chỉ được chứa chữ thường, số và ký tự _ . - (không có khoảng trắng).',
    };
  }

  return { valid: true, value };
}

export function usernameToSyntheticEmail(username: string): string {
  return `${username.trim().toLowerCase()}@acesun.clan`;
}

export function toYearMonthIndex(year: number, month: number): number {
  return year * 12 + month;
}

export function getJoinYearMonth(joinedAt: string): number {
  const match = /^(\d{4})-(\d{2})/.exec(joinedAt.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    return toYearMonthIndex(year, month);
  }

  const parsed = new Date(joinedAt);
  if (Number.isNaN(parsed.getTime())) {
    return 0;
  }

  return toYearMonthIndex(parsed.getUTCFullYear(), parsed.getUTCMonth() + 1);
}

/** Validates an external link, allowing only http: and https: protocols. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
