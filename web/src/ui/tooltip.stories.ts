import type { Meta, StoryObj } from '@storybook/html-vite';
import { onCard, page, part, row } from '../../.storybook/blocks';
import { badge } from './badge';
import { button } from './button';
import { h, icon } from './dom';

const meta: Meta = { title: 'Kit/Hint' };
export default meta;
type Story = StoryObj;

export const Hint: Story = {
  render: () =>
    page(
      part(
        'A hint on hover and focus',
        'Give any builder a title (or h() a title prop): the hint is shown at once, under the pointer or the focused control, and is read by a screen reader. A disabled button shows its hint too, so it can say why.',
        onCard(
          row(
            button({ text: 'Hover me', title: 'Shown at once, not after the browser\'s delay' }),
            button({ text: 'Buy', variant: 'primary', disabled: true, title: 'Not enough PEARL: 2,400 needed' }),
            button({ size: 'sm', title: 'Settings', attrs: { 'aria-label': 'Settings' } }, icon('gear')),
            badge('Preview', { tone: 'warn', title: 'Not onchain yet' }),
            h('span', { class: 'muted', title: 'Any element can carry one', text: 'plain text' }),
          ),
        ),
      ),
    ),
};
