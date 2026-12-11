import type { Meta, StoryObj } from '@storybook/html-vite';
import { page, part, row } from '../../.storybook/blocks';
import { badge } from './badge';
import { button } from './button';
import { ICON_NAMES, h, icon, segBar } from './dom';
import { emptyNote, notice } from './panel';
import { blank, blankBox, blankBtn, panelSkeleton } from './skeleton';

const meta: Meta = { title: 'Kit/Panels' };
export default meta;
type Story = StoryObj;

export const Panels: Story = {
  render: () =>
    page(
      part(
        'Card',
        'The panel most blocks stand on: the class "card" and a class of the page for padding and layout.',
        h('div', { class: 'card sb-panel sb-col' }, h('strong', { text: 'Carbon Rod' }), h('span', { class: 'muted', text: 'Casts further; the line holds heavier fish.' }), row(button({ text: 'Buy', variant: 'primary', size: 'sm' }), badge('2,400 PEARL', { tone: 'pearl', small: true }))),
      ),
      part('Nothing here yet', 'emptyNote(): one sentence that tells the player how the list fills up.', emptyNote('Your keepnet is empty. Go cast a line!')),
      part('A remark about the block under it', 'notice(): not an error; errors are toasts.', notice(badge('Demo', { tone: 'warn' }), ' The other anglers are generated for preview in the local game. They are not real players.')),
      part(
        'Segmented bar',
        'segBar(value, max, segments): progress in blocks. At least one block is lit while the value is above zero.',
        h('div', { class: 'card sb-panel sb-col' }, ...[0, 1, 4, 7, 10].map((v) => row(h('div', { style: 'width: 220px' }, segBar(v, 10, 10)), h('span', { class: 'muted small', text: `${v}/10` })))),
      ),
    ),
};

export const Skeleton: Story = {
  render: () =>
    page(
      part(
        'Still being read',
        'Blank blocks of the size of what will stand there: nothing to read, nothing to press. A page shows them while the player\'s own numbers are not known yet, in place of a guest\'s prompt or an empty save.',
        h('div', { class: 'card sb-panel sb-col' }, row(blank('Level 12 · 3,150 PEARL'), blankBtn('Claim', { variant: 'primary', size: 'sm' })), h('div', { style: 'width: 100%' }, blankBox(64))),
      ),
      part('A whole panel', 'panelSkeleton(label, { line, boxes, height }).', h('div', { class: 'card sb-panel' }, panelSkeleton('Loading your keepnet', { line: '12 fish in the keepnet', boxes: 3, height: 48 }))),
    ),
};

export const Icons: Story = {
  render: () =>
    page(
      part(
        'Pixel icons',
        'icon(name): drawn from rectangles in the colours of the theme, so they follow the time of day.',
        h('div', { class: 'card sb-panel sb-swatches' }, ...ICON_NAMES.map((n) => h('div', { class: 'sb-swatch' }, h('div', null, icon(n as Parameters<typeof icon>[0])), h('span', { class: 'sb-code', text: n })))),
      ),
    ),
};
