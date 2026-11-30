const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_SEC = 7 * 86400;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Formats a chat message ISO timestamp:
 * - Within 24 hours of `now`: `HH:mm` (e.g. `01:35`)
 * - Older than 24 hours: `Thứ 2, 30/11/2026 20:45`
 */
export function formatChatTimestamp(isoDate: string, now: Date = new Date()): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());

  if (now.getTime() - date.getTime() <= DAY_MS) {
    return `${hh}:${min}`;
  }

  const weekday = VIETNAMESE_WEEKDAYS[date.getDay()];
  const dd = pad2(date.getDate());
  const mm = pad2(date.getMonth() + 1);
  const yyyy = date.getFullYear();

  return `${weekday}, ${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

/**
 * Formats a BQT member's online/offline presence status in Vietnamese,
 * capping offline duration at 7 days.
 */
export function formatPresenceStatus(
  isOnline: boolean,
  lastSeenAt: string | null | undefined,
  now: Date = new Date()
): string {
  if (isOnline) {
    return 'Đang hoạt động';
  }

  if (!lastSeenAt) {
    return 'Offline 7 ngày trước';
  }

  const lastSeenMs = new Date(lastSeenAt).getTime();
  if (Number.isNaN(lastSeenMs)) {
    return 'Offline 7 ngày trước';
  }

  const diffSec = Math.max(0, Math.floor((now.getTime() - lastSeenMs) / 1000));

  if (diffSec < 60) {
    return 'Offline vài giây trước';
  }
  if (diffSec < 3600) {
    return `Offline ${Math.floor(diffSec / 60)} phút trước`;
  }
  if (diffSec < 86400) {
    return `Offline ${Math.floor(diffSec / 3600)} tiếng trước`;
  }
  if (diffSec < SEVEN_DAYS_SEC) {
    return `Offline ${Math.floor(diffSec / 86400)} ngày trước`;
  }

  return 'Offline 7 ngày trước';
}
