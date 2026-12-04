/** The header's numbers as text: a balance of any size fits, and never says more than the player holds. */
import { describe, expect, it } from 'vitest';
import { compactAmount, exactAmount, isCompacted } from './hud';

describe('a balance in the header', () => {
  it('is exact while it fits', () => {
    expect(compactAmount(0)).toBe('0');
    expect(compactAmount(4900)).toBe('4,900');
    expect(compactAmount(99_999)).toBe('99,999');
    expect(isCompacted(99_999)).toBe(false);
  });

  it('is shortened from 100,000 up, to six characters at most', () => {
    expect(compactAmount(100_000)).toBe('100K');
    expect(compactAmount(123_456)).toBe('123.4K');
    expect(compactAmount(1_234_567)).toBe('1.23M');
    expect(compactAmount(12_345_678)).toBe('12.34M');
    expect(compactAmount(123_456_789)).toBe('123.4M');
    expect(compactAmount(1_234_567_890)).toBe('1.23B');
    expect(compactAmount(5e12)).toBe('5T');
    for (const n of [100_000, 999_999, 1_000_000, 88_888_888, 999_999_999, 1e9, 987_654_321_098, 1e12]) expect(compactAmount(n).length, String(n)).toBeLessThanOrEqual(6);
    expect(isCompacted(123_456)).toBe(true);
  });

  it('is cut off, never rounded up: the header does not show more than there is', () => {
    expect(compactAmount(199_999)).toBe('199.9K');
    expect(compactAmount(999_999)).toBe('999.9K');
    expect(compactAmount(1_999_999)).toBe('1.99M');
    expect(compactAmount(999_999_999)).toBe('999.9M');
  });

  it('keeps the exact number for the hint and the screen reader', () => {
    expect(exactAmount(1_234_567)).toBe('1,234,567');
    expect(exactAmount(1234.9)).toBe('1,234');
  });

  it('shows nothing below zero and no fraction of a PEARL', () => {
    expect(compactAmount(-5)).toBe('0');
    expect(compactAmount(12.99)).toBe('12');
  });
});
