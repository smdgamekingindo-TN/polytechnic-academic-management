import { describe, expect, it } from 'vitest';
import { localTodayDate } from './AttendancePanel';

describe('localTodayDate', () => {
  it('formats the local calendar date without shifting to UTC', () => {
    const sample = new Date(2026, 11, 14, 0, 15, 0);
    expect(localTodayDate(sample)).toBe('2026-12-14');
  });
});
