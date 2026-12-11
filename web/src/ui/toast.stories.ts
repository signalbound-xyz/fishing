import type { Meta, StoryObj } from '@storybook/html-vite';
import { onCard, page, part, row } from '../../.storybook/blocks';
import { button } from './button';
import { h } from './dom';
import { toast } from './toast';

const meta: Meta = { title: 'Kit/Toast' };
export default meta;
type Story = StoryObj;

export const Toast: Story = {
  render: () =>
    page(
      part(
        'What just happened',
        'A short line in the corner that goes away by itself (a click removes it at once). ok for something done, err for something that failed, info for the rest. Never the only place an error is said if the player must act on it.',
        onCard(
          row(
            button({ text: 'Done', onclick: () => toast('Carbon Rod bought', 'ok') }),
            button({ text: 'Failed', variant: 'danger', onclick: () => toast('The transaction was rejected', 'err') }),
            button({ text: 'For your information', onclick: () => toast('A new week has started', 'info') }),
          ),
        ),
      ),
      part('How they look', null, h('div', { class: 'sb-col' }, h('div', { class: 'toast toast-ok', text: 'Carbon Rod bought' }), h('div', { class: 'toast toast-err', text: 'The transaction was rejected' }), h('div', { class: 'toast toast-info', text: 'A new week has started' }))),
    ),
};
