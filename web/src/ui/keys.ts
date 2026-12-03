/**
 * Space is a key of the game: it sets the hook and reels. On a page it is also the browser's "scroll down", and
 * between a cast and a bite, or after a fight, a press of it moved the water off the screen. So Space never
 * scrolls, on any page of the game (play/app.ts): the page is scrolled by the wheel, a touch, the arrows and
 * Page Down, as before.
 *
 * It stays what it is for anything that uses it itself: typing a space in a field, pressing a focused button or
 * link, ticking a box, moving a slider.
 */
const USES_SPACE =
  'input, textarea, select, button, a[href], summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="checkbox"], [role="switch"], [role="radio"], [role="option"], [role="menuitem"], [role="tab"], [role="slider"], [role="textbox"]';

interface Target {
  closest?(selector: string): unknown;
}
interface SpaceKey {
  code: string;
  defaultPrevented: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  target: unknown;
}

/** Would this key press scroll the page: Space (Shift+Space scrolls up) on something that has no use for it. */
export function spaceWouldScroll(e: SpaceKey): boolean {
  if (e.code !== 'Space' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const t = e.target as Target | null;
  return !(t && typeof t.closest === 'function' && t.closest(USES_SPACE));
}
