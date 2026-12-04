/**
 * The rules of the header's menus (ui/popover.ts) that need no page to be checked: which menu a press opens or
 * closes, where a menu goes under its button, and where the arrow keys take the focus inside one.
 */

/** A menu that is open: which one, and under which of its buttons (the game's header, the front page). */
export interface PopAt {
  id: string;
  place: string;
}

/** A press on the button of menu `id` at `place`: the menu closes if it is that one, and opens there otherwise. */
export function pressPop(open: PopAt | null, id: string, place: string): PopAt | null {
  return open && open.id === id && open.place === place ? null : { id, place };
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Placement {
  left: number;
  top: number;
  /** The room there is under the button: a menu taller than this scrolls inside itself. */
  maxHeight: number;
}

/**
 * A menu `width` wide under its button, its right edge on the button's right edge, moved as far as it takes to
 * stay inside the window. Null when the button has left the window (scrolled away with the header): there is
 * nothing to hang the menu on, and it closes.
 */
export function placeUnder(anchor: Box, width: number, view: { width: number; height: number }, gap = 6, edge = 8): Placement | null {
  if (anchor.bottom <= 0 || anchor.top >= view.height) return null;
  const room = Math.max(0, view.width - width - edge);
  const left = Math.round(Math.max(Math.min(edge, room), Math.min(room, anchor.right - width)));
  const top = Math.round(anchor.bottom + gap);
  return { left, top, maxHeight: Math.max(96, Math.floor(view.height - top - edge)) };
}

/** Where an arrow key, Home or End takes the focus among `n` items from item `i` (-1: none yet); null for any other key. */
export function stepIndex(i: number, n: number, key: string): number | null {
  if (n <= 0) return null;
  switch (key) {
    case 'ArrowDown':
    case 'ArrowRight':
      return i < 0 ? 0 : (i + 1) % n;
    case 'ArrowUp':
    case 'ArrowLeft':
      return i < 0 ? n - 1 : (i - 1 + n) % n;
    case 'Home':
      return 0;
    case 'End':
      return n - 1;
    default:
      return null;
  }
}
