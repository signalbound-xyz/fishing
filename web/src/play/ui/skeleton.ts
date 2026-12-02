/**
 * Loading blocks for everything that belongs to the signed-in player. While the sign-in is being restored, or the
 * account's state is being read for the first time, a block that would show the player's own numbers shows blank
 * boxes of about the same size instead: neither a guest's "connect" prompt nor an empty save's defaults, which
 * would both be replaced a moment later. The rule is the header's (`playerLoading`), so the page fills in at once.
 */
import { h, type Waiting } from '../../ui/dom';
import { playerLoading } from './header';

type Child = Node | string | null;

export const playerWaits = (): boolean => playerLoading(Date.now());

/** For `mount`: draw `view` while the player's state is not known. */
export const whilePlayerLoads = (view: () => Child | Child[]): Waiting => ({ wait: playerWaits, view });

/** A blank block as wide as `text` would be. The text is never shown: it only gives the block its size. */
export const blank = (text: string, cls = ''): HTMLElement => h('span', { class: `${cls} skel`.trim(), text, attrs: { 'aria-hidden': 'true' } });

/** A button that is not there yet: its size, no label, cannot be pressed. */
export const blankBtn = (text: string, cls = 'btn'): HTMLElement => h('button', { class: `${cls} skel`, text, disabled: true, attrs: { type: 'button', 'aria-hidden': 'true', tabindex: '-1' } });

/** A blank box of a card's or a row's height. */
export const blankBox = (height: number, cls = ''): HTMLElement => h('div', { class: `skel sk-box ${cls}`.trim(), style: `height:${height}px`, attrs: { 'aria-hidden': 'true' } });

/** A panel that is all the player's: a line of text and `boxes` rows of `height`. */
export function panelSkeleton(label: string, o: { line?: string; boxes: number; height: number; cls?: string }): HTMLElement {
  return h(
    'div',
    { class: `sk-panel ${o.cls ?? ''}`.trim(), attrs: { 'aria-busy': 'true', 'aria-label': label, role: 'status' } },
    o.line ? h('div', null, blank(o.line)) : null,
    Array.from({ length: o.boxes }, () => blankBox(o.height)),
  );
}
