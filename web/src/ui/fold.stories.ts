import type { Meta, StoryObj } from '@storybook/html-vite';
import { onCard, page, part } from '../../.storybook/blocks';
import { badge } from './badge';
import { h } from './dom';
import { foldHead } from './fold';

const meta: Meta = { title: 'Kit/Fold' };
export default meta;
type Story = StoryObj;

/** A heading with the part it opens. The heading is redrawn on every press, as a page redraws it. */
function fold(title: string, caret: 'start' | 'end', extra: Node | null = null): HTMLElement {
  let open = false;
  const host = h('div', null);
  const draw = (): void => {
    host.replaceChildren(foldHead({ open, caret, class: caret === 'end' ? 'sb-fold-wide' : undefined, ontoggle: () => { open = !open; draw(); } }, h('span', { text: title }), extra));
    if (open) host.append(h('p', { class: 'muted', style: 'margin: 8px 0 0', text: 'The part that was folded away: a list, a table, a few settings.' }));
  };
  draw();
  return host;
}

export const Fold: Story = {
  render: () =>
    page(
      part('A heading that opens a part of the page', 'The arrow points right while the part is closed and down while it is open. The page gives the heading its padding and lays out what stands in it.', onCard(fold('How scores are counted', 'start'))),
      part('The arrow at the far end', 'For a wide row with more than a title in it.', onCard(fold('River', 'end', badge('8 of 12', { small: true })))),
    ),
};
