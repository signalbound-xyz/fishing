import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { code, col, onCard, page, part, row } from '../../.storybook/blocks';
import { button } from './button';
import { checkbox, field, slider, textInput, type TextInputOpts } from './field';

const meta: Meta<TextInputOpts> = {
  title: 'Kit/Fields',
  argTypes: {
    kind: { control: 'inline-radio', options: ['text', 'search', 'number'] },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    disabled: { control: 'boolean' },
    invalid: { control: 'boolean' },
  },
};
export default meta;
type Story = StoryObj<TextInputOpts>;

export const Playground: Story = {
  args: { label: 'Species', placeholder: 'Find a species', value: '', kind: 'search', size: 'md', disabled: false, invalid: false, oninput: fn() },
  render: (a) => textInput(a),
};

export const TextInputs: Story = {
  render: () =>
    page(
      part('Kinds', 'text, search (with the browser\'s clear button) and number (digits, right aligned).', onCard(row(textInput({ label: 'Name', placeholder: 'Text' }), textInput({ label: 'Search', kind: 'search', placeholder: 'Find a species' }), textInput({ label: 'Amount', kind: 'number', value: '1.5', class: 'xc-input' })))),
      part('Sizes', null, onCard(row(textInput({ label: 'Small', size: 'sm', placeholder: 'Small' }), textInput({ label: 'Medium', placeholder: 'Medium' }), textInput({ label: 'Large', size: 'lg', placeholder: 'Large' })))),
      part('States', null, onCard(row(textInput({ label: 'Disabled', value: 'Disabled', disabled: true }), textInput({ label: 'Invalid', value: '-4', invalid: true })))),
      part(
        'With a name, a hint and an error',
        'field() puts a control under its visible name.',
        onCard(
          row(
            field({ label: 'BLEND to change', hint: 'At least 0.01' }, textInput({ label: 'BLEND to change', kind: 'number', value: '1' })),
            field({ label: 'BLEND to change', error: 'More than you have' }, textInput({ label: 'BLEND to change', kind: 'number', value: '900', invalid: true })),
          ),
        ),
      ),
      part('Beside a button', 'A field and a button of the same size stand on one line.', onCard(row(textInput({ label: 'Amount', kind: 'number', value: '1' }), button({ text: 'Change', variant: 'primary' })), row(textInput({ label: 'Find', kind: 'search', size: 'sm', placeholder: 'Find' }), button({ text: 'Clear', size: 'sm' })))),
    ),
};

export const Checkbox: Story = {
  render: () =>
    onCard(
      col(
        checkbox({ label: 'Ambient sound', checked: true, onchange: fn() }).el,
        checkbox({ label: 'Show hints', hint: 'off by default', onchange: fn() }).el,
        checkbox({ label: 'Not available', disabled: true }).el,
        checkbox({ label: 'On and locked', checked: true, disabled: true }).el,
      ),
    ),
};

export const Slider: Story = {
  render: () => {
    const out = code('60');
    const s = slider({ label: 'Volume', min: 0, max: 100, step: 5, value: 60, oninput: (v) => (out.textContent = String(v)) });
    const box = document.createElement('div');
    box.className = 'sb-narrow';
    box.append(s);
    return onCard(col(box, out, (() => { const d = document.createElement('div'); d.className = 'sb-narrow'; d.append(slider({ label: 'Disabled', min: 0, max: 100, value: 30, disabled: true })); return d; })()));
  },
};
