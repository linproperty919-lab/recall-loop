import { describe, expect, it } from 'vitest';
import { dueLabel } from './dom';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

describe('dueLabel', () => {
  it('says today for anything already due, even late in the day', () => {
    expect(dueLabel(at(22, 0), at(22, 15))).toBe('today');
    expect(dueLabel(at(21, 0), at(22, 23, 59))).toBe('today');
  });
  it('counts calendar days, not hours', () => {
    expect(dueLabel(at(23, 0), at(22, 15))).toBe('tomorrow');
    expect(dueLabel(at(23, 0), at(22, 0, 30))).toBe('tomorrow');
    expect(dueLabel(at(25, 0), at(22, 23))).toBe('in 3 days');
  });
});
