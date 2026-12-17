import { describe, it, expect } from 'vitest';
import { combineLocalDateAndTimeToIso } from './formatters';

describe('combineLocalDateAndTimeToIso', () => {
  it('combines valid date and time into timezone-aware ISO string preserving instant', () => {
    const iso = combineLocalDateAndTimeToIso('2026-12-16', '10:30');
    expect(iso).not.toBeNull();
    expect(iso!).toMatch(/^2026-12-16T10:30:00[+-]\d{2}:\d{2}$/);
    const parsed = new Date(iso!);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(16);
    expect(parsed.getHours()).toBe(10);
    expect(parsed.getMinutes()).toBe(30);
  });

  it('accepts explicit midnight 00:00', () => {
    const iso = combineLocalDateAndTimeToIso('2026-12-16', '00:00');
    expect(iso).not.toBeNull();
    expect(iso!).toMatch(/^2026-12-16T00:00:00[+-]\d{2}:\d{2}$/);
  });

  it('rejects missing date, missing time, invalid calendar dates, and invalid times', () => {
    expect(combineLocalDateAndTimeToIso('', '10:30')).toBeNull();
    expect(combineLocalDateAndTimeToIso('2026-12-16', '')).toBeNull();
    expect(combineLocalDateAndTimeToIso('2026-02-30', '10:30')).toBeNull();
    expect(combineLocalDateAndTimeToIso('2026-12-16', '25:00')).toBeNull();
  });
});
