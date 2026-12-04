/**
 * The header's menus (Settings, Account): one panel per menu for the whole page, placed under the button that
 * opened it. The buttons are redrawn with the header like everything in it; a panel is not, so a redraw of the
 * header (energy coming back, a balance read, a transaction changing state) never closes a menu or takes a slider
 * out of the player's hand.
 *
 * One menu is open at a time. It closes on a press outside it, on Escape (the keyboard goes back to its button),
 * when the keyboard leaves it, when the page changes, and when its button is gone. The rules that need no page are
 * in popoverRules.ts.
 */
import { emit, subscribe } from '../store';
import { h } from './dom';
import { placeUnder, pressPop, stepIndex, type PopAt } from './popoverRules';

export interface PopApi {
  /** Closes the menu. `back`: the keyboard returns to the button that opened it. */
  close(back?: boolean): void;
}

export interface PopSpec {
  id: string;
  /** The panel's accessible name. */
  label: string;
  /** A `menu` is a list of actions walked with the arrow keys; a `dialog` holds controls of its own. */
  role: 'dialog' | 'menu';
  /** Draws the panel: when it opens, and again whenever `sig` changes while it is open. */
  fill(el: HTMLElement, api: PopApi): void;
  /** What the panel is drawn from, when that can change under an open menu. */
  sig?(): string;
  /** False: what the menu was opened for is gone (another account signed in), and it closes. */
  alive?(): boolean;
  /** Where the keyboard goes when the menu opens; the first thing in it that takes the focus otherwise. */
  first?(el: HTMLElement): HTMLElement | null;
  /**
   * The panel is emptied when it closes. For a menu that shows whose account it is: nothing of that person stays
   * on the page, not even out of sight, for whoever signs in next.
   */
  forget?: boolean;
}

const specs = new Map<string, PopSpec>();
const hosts = new Map<string, HTMLElement>();
let open: PopAt | null = null;
let drawn = '';
let wired = false;
/** Keys pressed down inside the menu: their release belongs to the menu too (see `ownKeys`). */
const held = new Set<string>();
const listeners = new Set<() => void>();

export function definePop(spec: PopSpec): void {
  specs.set(spec.id, spec);
}

/** Called when a menu opens or closes: for a view that is not redrawn by the store (the front page). */
export function onPopChange(f: () => void): void {
  listeners.add(f);
}

/** Which menu is open, for a view that redraws only on change. */
export const popSig = (): string => (open ? `${open.id}@${open.place}` : '');
export const isPopOpen = (id: string, place: string): boolean => !!open && open.id === id && open.place === place;

const triggerOf = (at: PopAt): HTMLElement | null => document.querySelector<HTMLElement>(`[data-pop="${at.id}"][data-pop-place="${at.place}"]`);
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex]:not([tabindex="-1"])';
const USES_KEYS = 'button, a[href], input, [role="menuitem"], [role="radio"]';

function changed(): void {
  emit();
  listeners.forEach((f) => f());
}

/** Under its button, inside the window. A button that is gone or out of sight has no menu. */
function place(): void {
  if (!open) return;
  const host = hosts.get(open.id);
  const anchor = triggerOf(open);
  if (!host || !anchor || anchor.getClientRects().length === 0) return closePop();
  const at = placeUnder(anchor.getBoundingClientRect(), host.offsetWidth, { width: window.innerWidth, height: window.innerHeight });
  if (!at) return closePop();
  host.style.left = `${at.left}px`;
  host.style.top = `${at.top}px`;
  host.style.maxHeight = `${at.maxHeight}px`;
}

/** Puts a panel out of sight, and empties it when its menu asked for that. */
function hide(id: string): void {
  const host = hosts.get(id);
  if (!host) return;
  host.classList.add('hidden');
  if (specs.get(id)?.forget) host.replaceChildren();
}

export function closePop(back = false): void {
  if (!open) return;
  const at = open;
  open = null;
  held.clear();
  hide(at.id);
  changed();
  // the header is drawn again a moment later (store.ts): the keyboard is put on the new button, once it is there
  if (back) queueMicrotask(() => triggerOf(at)?.focus({ preventScroll: true }));
}

const api: PopApi = { close: closePop };

function items(host: HTMLElement): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}

/**
 * Space and Enter are keys of the game as well (they set the hook and reel, play/ui/pond.ts). A press that begins
 * inside a menu is the menu's: it does not reach the water. A key that was already held when the menu took the
 * keyboard is left to the game, so its release still lets the reel go.
 */
function ownKeys(host: HTMLElement): void {
  host.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.code !== 'Enter') return;
    if (!e.repeat) held.add(e.code);
    if (!held.has(e.code)) return;
    e.stopPropagation();
    // on something that has no use for it, Space would scroll the page under the menu
    if (e.code === 'Space' && !(e.target as Element | null)?.closest?.(USES_KEYS)) e.preventDefault();
  });
  host.addEventListener('keyup', (e) => {
    if (held.delete(e.code)) e.stopPropagation();
  });
}

function create(spec: PopSpec): HTMLElement {
  const host = h('div', { class: `pop pop-${spec.id} hidden`, attrs: { role: spec.role, 'aria-label': spec.label, tabindex: '-1', 'data-pop-panel': spec.id } });
  ownKeys(host);
  host.addEventListener('keydown', (e) => {
    if (spec.role !== 'menu') return;
    const list = items(host);
    const to = stepIndex(list.indexOf(document.activeElement as HTMLElement), list.length, e.key);
    if (to === null) return;
    e.preventDefault();
    list[to]?.focus();
  });
  // tabbing out of it puts it away
  host.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Element | null;
    if (open?.id === spec.id && to && !host.contains(to) && !to.closest?.(`[data-pop="${spec.id}"]`)) closePop();
  });
  document.body.append(host);
  return host;
}

/** The page-wide listeners, added once, with the first menu that opens. */
function wire(): void {
  if (wired) return;
  wired = true;
  // a press anywhere else puts the menu away; its own button answers for itself
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!open) return;
      const t = e.target as Element | null;
      if (t && !hosts.get(open.id)?.contains(t) && !t.closest?.(`[data-pop="${open.id}"]`)) closePop();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (!open || e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      closePop(true);
    },
    true,
  );
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, { passive: true });
  window.addEventListener('hashchange', () => closePop());
  // the page was drawn again: the button may have moved, and what the menu shows may have changed
  subscribe(() => {
    if (!open) return;
    const spec = specs.get(open.id);
    const host = hosts.get(open.id);
    if (!spec || !host) return;
    if (spec.alive && !spec.alive()) return closePop();
    const now = spec.sig?.() ?? '';
    if (now !== drawn) {
      drawn = now;
      // the keyboard stays on the action it was on
      const was = items(host).indexOf(document.activeElement as HTMLElement);
      spec.fill(host, api);
      if (was >= 0) items(host)[Math.min(was, items(host).length - 1)]?.focus({ preventScroll: true });
    }
    requestAnimationFrame(place);
  });
}

function show(at: PopAt): void {
  const spec = specs.get(at.id);
  if (!spec) return;
  if (open) {
    hide(open.id);
    held.clear();
  }
  wire();
  let host = hosts.get(at.id);
  if (!host) hosts.set(at.id, (host = create(spec)));
  open = at;
  drawn = spec.sig?.() ?? '';
  spec.fill(host, api);
  host.classList.remove('hidden');
  place();
  changed();
  (spec.first?.(host) ?? host.querySelector<HTMLElement>(FOCUSABLE) ?? host).focus({ preventScroll: true });
}

/** A press on a menu's button: opens it there, or closes it if it is open there. */
export function togglePop(id: string, place: string): void {
  const next = pressPop(open, id, place);
  if (next) show(next);
  else closePop(true);
}

interface ButtonOpts {
  class: string;
  /** The button's accessible name. */
  label: string;
  /** The hint under the pointer. Not shown while the menu is open: it would cover the menu it names. */
  title?: string;
  disabled?: boolean;
}

/** A button of the header that opens menu `id`. `place` tells its copies apart (the game's header, the front page). */
export function popButton(id: string, place: string, o: ButtonOpts, ...children: (Node | string | null)[]): HTMLElement {
  const on = isPopOpen(id, place);
  return h(
    'button',
    {
      class: on ? `${o.class} active` : o.class,
      title: on ? undefined : o.title,
      disabled: o.disabled,
      attrs: { type: 'button', 'aria-label': o.label, 'aria-haspopup': specs.get(id)?.role ?? 'dialog', 'aria-expanded': String(on), 'data-pop': id, 'data-pop-place': place },
      onclick: () => togglePop(id, place),
    },
    ...children,
  );
}
