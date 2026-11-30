import { describe, it, expect } from 'vitest';
import {
  formatVnd,
  normalizeUsername,
  usernameToSyntheticEmail,
  toYearMonthIndex,
  getJoinYearMonth,
  safeExternalUrl,
} from '../lib/format';

describe('formatVnd', () => {
  it('formats positive VND amounts with dot separators and đ suffix', () => {
    expect(formatVnd(50000)).toBe('50.000 đ');
    expect(formatVnd(1250000)).toBe('1.250.000 đ');
  });

  it('formats zero and negative amounts cleanly', () => {
    expect(formatVnd(0)).toBe('0 đ');
    expect(formatVnd(-25000)).toBe('-25.000 đ');
  });
});

describe('normalizeUsername', () => {
  it('trims and lowercases valid usernames', () => {
    expect(normalizeUsername('  TSTp_01 ')).toEqual({
      valid: true,
      value: 'tstp_01',
    });
    expect(normalizeUsername('ace.sun-01')).toEqual({
      valid: true,
      value: 'ace.sun-01',
    });
  });

  it('rejects usernames with spaces or invalid characters before auth calls', () => {
    const withSpace = normalizeUsername('user space');
    expect(withSpace.valid).toBe(false);
    expect(withSpace.error).toBeTruthy();

    const withAt = normalizeUsername('user@gmail.com');
    expect(withAt.valid).toBe(false);
    expect(withAt.error).toBeTruthy();
  });

  it('enforces length bounds 3..24 on [a-z0-9_.-]', () => {
    const tooShort = normalizeUsername('ab');
    expect(tooShort.valid).toBe(false);
    expect(tooShort.error).toBeTruthy();

    const tooLong = normalizeUsername('a'.repeat(25));
    expect(tooLong.valid).toBe(false);
    expect(tooLong.error).toBeTruthy();

    expect(normalizeUsername('abc')).toEqual({ valid: true, value: 'abc' });
    expect(normalizeUsername('a'.repeat(24))).toEqual({
      valid: true,
      value: 'a'.repeat(24),
    });
  });
});

describe('usernameToSyntheticEmail', () => {
  it('maps normalized username to @acesun.clan synthetic email', () => {
    expect(usernameToSyntheticEmail('tstp')).toBe('tstp@acesun.clan');
    expect(usernameToSyntheticEmail('  TSTp ')).toBe('tstp@acesun.clan');
  });
});

describe('year-month helpers', () => {
  it('computes comparable year-month indices', () => {
    expect(toYearMonthIndex(2026, 12)).toBe(2026 * 12 + 12);
    expect(toYearMonthIndex(2027, 1)).toBe(2027 * 12 + 1);
    expect(toYearMonthIndex(2027, 1)).toBeGreaterThan(toYearMonthIndex(2026, 12));
  });

  it('extracts year-month index from ISO date strings', () => {
    expect(getJoinYearMonth('2026-12-01')).toBe(toYearMonthIndex(2026, 12));
    expect(getJoinYearMonth('2027-01-15T10:30:00Z')).toBe(
      toYearMonthIndex(2027, 1)
    );
  });
});

describe('safeExternalUrl', () => {
  it('allows http and https URLs and rejects unsafe protocols', () => {
    expect(safeExternalUrl('https://facebook.com/acesun')).toBe('https://facebook.com/acesun');
    expect(safeExternalUrl('  http://example.com/u/1  ')).toBe('http://example.com/u/1');
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeExternalUrl('vbscript:msgbox(1)')).toBeNull();
    expect(safeExternalUrl('not a url')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
  });
});
