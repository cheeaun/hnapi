import { describe, expect, it } from 'vitest';
import { timeAgo } from '../src/timeAgo.js';

const NOW = Date.UTC(2026, 11, 17, 12, 0, 0);
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const past = (ms) => timeAgo(NOW - ms, NOW);
const future = (ms) => timeAgo(NOW + ms, NOW);

describe('timeAgo', () => {
  it('returns Invalid date for invalid input', () => {
    expect(timeAgo(NaN, NOW)).toBe('Invalid date');
    expect(timeAgo(Infinity, NOW)).toBe('Invalid date');
  });

  it('matches English relative-time boundaries', () => {
    const cases = [
      [0, 'a few seconds ago', 'a few seconds ago'],
      [44 * SEC, 'a few seconds ago', 'in a few seconds'],
      [45 * SEC, 'a minute ago', 'in a minute'],
      [89 * SEC, 'a minute ago', 'in a minute'],
      [90 * SEC, '2 minutes ago', 'in 2 minutes'],
      [44 * MIN, '44 minutes ago', 'in 44 minutes'],
      [45 * MIN, 'an hour ago', 'in an hour'],
      [89 * MIN, 'an hour ago', 'in an hour'],
      [90 * MIN, '2 hours ago', 'in 2 hours'],
      [21 * HOUR, '21 hours ago', 'in 21 hours'],
      [22 * HOUR, 'a day ago', 'in a day'],
      [35 * HOUR, 'a day ago', 'in a day'],
      [36 * HOUR, '2 days ago', 'in 2 days'],
      [25 * DAY, '25 days ago', 'in 25 days'],
      [26 * DAY, 'a month ago', 'in a month'],
      [45 * DAY, 'a month ago', 'in a month'],
      [46 * DAY, '2 months ago', 'in a month'],
      [90 * DAY, '3 months ago', 'in 3 months'],
      [318 * DAY, '10 months ago', 'in 10 months'],
      [319 * DAY, 'a year ago', 'in 10 months'],
      [547 * DAY, 'a year ago', 'in a year'],
      [548 * DAY, '2 years ago', 'in 2 years'],
      [10000 * DAY, '27 years ago', 'in 27 years'],
    ];
    for (const [ms, expectedPast, expectedFuture] of cases) {
      expect(past(ms), `past ${ms}`).toBe(expectedPast);
      expect(future(ms), `future ${ms}`).toBe(expectedFuture);
    }
  });

  it('handles calendar-month clamping at month ends and leap years', () => {
    expect(timeAgo(Date.UTC(2024, 7, 30, 0, 1), Date.UTC(2026, 1, 28, 0, 1))).toBe('2 years ago');
    expect(timeAgo(Date.UTC(2024, 1, 29), Date.UTC(2026, 1, 28))).toBe('2 years ago');
    expect(timeAgo(Date.UTC(2025, 1, 28), Date.UTC(2025, 0, 31))).toBe('in a month');
  });

  it('uses Date.now by default', () => {
    expect(timeAgo(Date.now() - 3 * HOUR)).toBe('3 hours ago');
  });
});
