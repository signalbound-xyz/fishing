import { describe, expect, it } from 'vitest';
import { latest } from './latest';

describe('answers that arrive out of order', () => {
  it('takes answers in the order their reads were started', () => {
    const l = latest();
    const a = l.begin();
    const b = l.begin();
    expect(l.accept(a)).toBe(true);
    expect(l.accept(b)).toBe(true);
  });

  it('drops an older answer that comes back after a newer one', () => {
    const l = latest();
    const slow = l.begin();
    const quick = l.begin();
    expect(l.accept(quick)).toBe(true);
    // the read that was started first finishes last: what is on screen must not go back to it
    expect(l.fresh(slow)).toBe(false);
    expect(l.accept(slow)).toBe(false);
  });

  it('never takes the same answer twice', () => {
    const l = latest();
    const a = l.begin();
    expect(l.accept(a)).toBe(true);
    expect(l.accept(a)).toBe(false);
  });

  it('leaves an older answer usable when the newer read was not taken', () => {
    // the newer read failed and was not put on screen: the older one is still the best there is
    const l = latest();
    const older = l.begin();
    const failed = l.begin();
    expect(l.fresh(failed)).toBe(true);
    expect(l.accept(older)).toBe(true);
    expect(l.accept(failed)).toBe(true);
  });

  it('keeps the reads of two rooms apart', () => {
    const one = latest();
    const two = latest();
    const a = one.begin();
    one.accept(a);
    const b = two.begin();
    expect(two.accept(b)).toBe(true);
  });
});
