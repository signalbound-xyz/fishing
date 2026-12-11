/**
 * Blank blocks shown where something is still being read: the size of what will stand there, nothing to read and
 * nothing to press. When a page shows them is the page's to decide (play/ui/skeleton.ts); the look is in
 * styles/kit.css (`.skel`); the catalogue is in Storybook (Kit / Skeleton).
 */
import { button, type ButtonOpts } from './button';
import { h } from './dom';

/** A blank block as wide as `text` would be. The text is never shown: it only gives the block its size. */
export const blank = (text: string, cls = ''): HTMLElement => h('span', { class: `${cls} skel`.trim(), text, attrs: { 'aria-hidden': 'true' } });

/** A button that is not there yet: its size, no label, cannot be pressed. */
export const blankBtn = (text: string, look: Pick<ButtonOpts, 'variant' | 'size' | 'class'> = {}): HTMLElement =>
  button({ ...look, text, disabled: true, class: `${look.class ? `${look.class} ` : ''}skel`, attrs: { 'aria-hidden': 'true', tabindex: '-1' } });

/** A blank box of a card's or a row's height. */
export const blankBox = (height: number, cls = ''): HTMLElement => h('div', { class: `skel sk-box ${cls}`.trim(), style: `height:${height}px`, attrs: { 'aria-hidden': 'true' } });

/** A panel that is still being read: a line of text and `boxes` rows of `height`. */
export function panelSkeleton(label: string, o: { line?: string; boxes: number; height: number; cls?: string }): HTMLElement {
  return h(
    'div',
    { class: `sk-panel ${o.cls ?? ''}`.trim(), attrs: { 'aria-busy': 'true', 'aria-label': label, role: 'status' } },
    o.line ? h('div', null, blank(o.line)) : null,
    Array.from({ length: o.boxes }, () => blankBox(o.height)),
  );
}
