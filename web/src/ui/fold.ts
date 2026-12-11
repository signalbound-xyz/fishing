/**
 * The heading of a part of the page that opens and closes. One builder, so that every such heading has the same
 * arrow (right when closed, down when open), the same hover and the same words for a screen reader.
 * The look is in styles/kit.css (`.fold-head`); the catalogue is in Storybook (Kit / Fold).
 */
import { h } from './dom';

type Child = Node | string | number | null | undefined | false;

export interface FoldHeadOpts {
  open: boolean;
  ontoggle: () => void;
  id?: string;
  /** The id of the part this heading opens, when it is in the page. */
  controls?: string;
  /** Where the arrow stands: before the title (the default) or at the far end of a wide row. */
  caret?: 'start' | 'end';
  /** Classes of the place it stands in: its padding and how its children are laid out. */
  class?: string;
  attrs?: Record<string, string>;
}

export function foldHead(o: FoldHeadOpts, ...children: Child[]): HTMLButtonElement {
  const caret = h('span', { class: 'fold-caret', attrs: { 'aria-hidden': 'true' } });
  const attrs: Record<string, string> = { type: 'button', 'aria-expanded': String(o.open), ...(o.controls ? { 'aria-controls': o.controls } : {}), ...(o.id ? { id: o.id } : {}), ...o.attrs };
  return h('button', { class: `fold-head${o.class ? ` ${o.class}` : ''}`, attrs, onclick: () => o.ontoggle() }, o.caret === 'end' ? null : caret, ...children, o.caret === 'end' ? caret : null);
}
