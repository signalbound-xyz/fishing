import type { Meta, StoryObj } from '@storybook/html-vite';
import { code, col, onCard, page, part, row } from '../../.storybook/blocks';
import { dropdown, type DropdownOption } from './dropdown';

const meta: Meta = { title: 'Kit/Dropdown' };
export default meta;
type Story = StoryObj;

const SORT: DropdownOption[] = [
  { value: 'new', label: 'Newest first' },
  { value: 'heavy', label: 'Heaviest first' },
  { value: 'rare', label: 'Rarest first' },
];
const WATERS: DropdownOption[] = [
  { value: 'all', label: 'All waters', hint: '128 casts' },
  { value: 'river', label: 'River', hint: '84 casts' },
  { value: 'lake', label: 'Lake', hint: '44 casts' },
  { value: 'sea', label: 'Open sea', hint: '0 casts' },
];

/** A dropdown is redrawn with its new value, as a page does on a change of the store. */
function live(label: string, options: DropdownOption[], small = false): HTMLElement {
  const host = document.createElement('div');
  const said = code(`value: ${options[0].value}`);
  const draw = (value: string): void => {
    said.textContent = `value: ${value}`;
    host.replaceChildren(dropdown({ label, value, options, small, onPick: draw }));
  };
  draw(options[0].value);
  return col(host, said);
}

export const Dropdown: Story = {
  render: () =>
    page(
      part('One of many', 'Replaces the native select: a button and a list, with the keyboard (arrows, Home, End, Enter, Escape). For two to four values that fit in a row, use a segmented switch.', onCard(row(live('Sort', SORT)))),
      part('With a remark on each option', null, onCard(row(live('Water', WATERS)))),
      part('Small and disabled', null, onCard(row(live('Sort', SORT, true), dropdown({ label: 'Sort', value: 'new', options: SORT, disabled: true, onPick: () => undefined })))),
    ),
};
