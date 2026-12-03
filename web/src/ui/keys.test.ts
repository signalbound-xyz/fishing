import { describe, expect, it } from 'vitest';
import { spaceWouldScroll } from './keys';

const key = (over: Partial<Parameters<typeof spaceWouldScroll>[0]> = {}) => ({ code: 'Space', defaultPrevented: false, ctrlKey: false, metaKey: false, altKey: false, target: { closest: () => null }, ...over });
/** An element inside (or being) something that matches one of these selectors. */
const inside = (...matching: string[]) => ({ closest: (sel: string) => (sel.split(', ').some((s) => matching.includes(s)) ? {} : null) });

describe('Space at the water', () => {
  it('would scroll the page from the page itself', () => {
    expect(spaceWouldScroll(key())).toBe(true);
    // a target that is not an element (the window, the document)
    expect(spaceWouldScroll(key({ target: null }))).toBe(true);
    expect(spaceWouldScroll(key({ target: {} }))).toBe(true);
  });

  it('is left to whatever uses it', () => {
    for (const el of ['input', 'textarea', 'select', 'button', 'a[href]', '[role="slider"]', '[role="checkbox"]']) expect(spaceWouldScroll(key({ target: inside(el) }))).toBe(false);
  });

  it('is only Space, and not a shortcut', () => {
    expect(spaceWouldScroll(key({ code: 'Enter' }))).toBe(false);
    expect(spaceWouldScroll(key({ code: 'ArrowDown' }))).toBe(false);
    expect(spaceWouldScroll(key({ ctrlKey: true }))).toBe(false);
    expect(spaceWouldScroll(key({ metaKey: true }))).toBe(false);
    expect(spaceWouldScroll(key({ altKey: true }))).toBe(false);
  });

  it('is not touched twice', () => {
    // the game took the press (set the hook, reeled): nothing more to do
    expect(spaceWouldScroll(key({ defaultPrevented: true }))).toBe(false);
  });
});
