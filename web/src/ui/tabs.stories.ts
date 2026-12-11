import type { Meta, StoryObj } from '@storybook/html-vite';
import { code, col, onCard, page, part } from '../../.storybook/blocks';
import { icon } from './dom';
import { segmented, setActiveTab, tabs } from './tabs';

const meta: Meta = { title: 'Kit/Tabs' };
export default meta;
type Story = StoryObj;

/** A row whose open tab moves when another is pressed, as the pond's panel does. */
function live(kind: 'line' | 'chips', items: { id: string; label: string; count?: string; ready?: boolean }[]): HTMLElement {
  const row: HTMLElement = tabs({ label: 'Example', kind, items, active: items[0].id, onpick: (id) => setActiveTab(row, id) });
  return row;
}

export const Line: Story = {
  render: () =>
    page(
      part('The parts of a page', 'Buttons in a tablist: pressing one calls onpick. A count is a small number after the label; "ready" outlines a tab that has something waiting.', onCard(live('line', [{ id: 'keepnet', label: 'Keepnet', count: '12' }, { id: 'daily', label: 'Daily', count: '1 to claim', ready: true }, { id: 'collection', label: 'Collection', count: '44' }]))),
      part('Pages of their own', 'Tabs with an href are links in a nav; the open one is marked as the current page.', onCard(tabs({ label: 'My Room', active: 'room', items: [{ id: 'room', label: 'Trophy Room', href: '#/room' }, { id: 'stats', label: 'My Stats', href: '#/profile' }] }))),
    ),
};

export const Chips: Story = {
  render: () => page(part('Sections inside a part', 'kind: "chips". For jumping between the sections of one long panel.', onCard(live('chips', [{ id: 'river', label: 'River', count: '8/12' }, { id: 'lake', label: 'Lake', count: '3/10' }, { id: 'sea', label: 'Sea', count: '0/14' }, { id: 'ice', label: 'Ice hole' }])))),
};

export const Segmented: Story = {
  name: 'Segmented switch',
  render: () => {
    const said = code('scope: week');
    const scope = segmented({ label: 'Scope', value: 'week', options: [{ value: 'week', label: 'This week' }, { value: 'all', label: 'All time' }], onpick: (v) => { scope.set(v); said.textContent = `scope: ${v}`; } });
    const time = segmented({
      label: 'Time of day',
      class: 'set-times',
      value: 'night',
      options: (['morning', 'day', 'evening', 'night'] as const).map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1), art: icon(v) })),
      onpick: (v) => time.set(v),
    });
    scope.set('week');
    time.set('night');
    return page(
      part('One of a few values', 'A radio group: Tab reaches the chosen one, the arrow keys move the choice.', onCard(col(scope.el, said))),
      part('With a picture', 'Each option may carry a pixel icon above its name (Settings: time of day).', onCard(time.el)),
    );
  },
};
