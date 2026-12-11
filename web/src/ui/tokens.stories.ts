import type { Meta, StoryObj } from '@storybook/html-vite';
import { page, part } from '../../.storybook/blocks';
import { h } from './dom';

const meta: Meta = { title: 'Kit/Overview' };
export default meta;
type Story = StoryObj;

const swatches = (names: string[]): HTMLElement =>
  h('div', { class: 'sb-swatches' }, ...names.map((n) => h('div', { class: 'sb-swatch' }, h('div', { class: 'sb-chip', style: `background: var(${n})` }), h('span', { class: 'sb-code', text: n }))));

const RULES: [string, string][] = [
  ['One builder per control', 'A page never writes class="btn" by hand: it calls button(), badge(), textInput(), tabs(), openModal() from src/ui. The look of all of them is in one sheet, src/styles/kit.css.'],
  ['Pages add layout only', 'A class given to a builder places the control (width, margin, grid area). Colour, size, border and states come from the options: variant, size, tone.'],
  ['Colours come from tokens', 'Every colour is a variable of src/styles/tokens.css. The four times of day change the variables, never the components. Try the toolbar above.'],
  ['Two typefaces', 'Silkscreen (--font-px) for titles, numbers of the scene and small captions; IBM Plex Sans (--font-body) for everything that is read.'],
  ['States are said, not only shown', 'busy sets aria-busy, a switch aria-pressed, a fold aria-expanded, an invalid field aria-invalid. Hints are data-tip and read aloud.'],
];

export const Overview: Story = {
  render: () =>
    page(
      h('h2', { style: 'margin: 0; font: 400 18px/1.2 var(--font-px)', text: 'The interface kit' }),
      h('p', { class: 'sb-say', text: 'Everything the pages of the game are put together from. Each entry on the left shows one piece in all its kinds and states, with a sentence on when to use which.' }),
      ...RULES.map(([t, s]) => part(t, s)),
    ),
};

export const Colours: Story = {
  render: () =>
    page(
      part('Surfaces and lines', 'The page, the panels on it (three depths) and the lines between them.', swatches(['--bg', '--bg-deep', '--panel', '--panel-2', '--panel-3', '--line', '--line-soft', '--scrim'])),
      part('Text', 'From the loudest to the quietest. --ink is text on an accent or rarity fill.', swatches(['--text', '--text-2', '--muted', '--dim', '--ink'])),
      part('Accent', 'The colour of what can be pressed and of what is chosen.', swatches(['--accent', '--accent-hi', '--accent-lo', '--accent-wash', '--accent-line'])),
      part('Meaning', 'How things stand, energy and the two currencies.', swatches(['--ok', '--warn', '--danger', '--danger-hi', '--en', '--pearl', '--blend'])),
      part('Rarity', 'Common to Mythic. --r4 is also the gold of a prize.', swatches(['--r0', '--r1', '--r2', '--r3', '--r4', '--r5'])),
    ),
};

const LINE = 'A pike of 4.82 kg, the heaviest of the week';

export const Type: Story = {
  render: () =>
    page(
      part(
        'Silkscreen (--font-px)',
        'Titles, captions in capitals, numbers of the scene. Never for a sentence.',
        h('div', { class: 'card sb-panel sb-col' }, h('span', { style: 'font: 400 22px/1.2 var(--font-px)', text: 'Season Hunt' }), h('span', { style: 'font: 400 15px/1.2 var(--font-px)', text: 'Trophy Room' }), h('span', { style: 'font: 400 10px/1.2 var(--font-px); letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted)', text: 'This week' })),
      ),
      part(
        'IBM Plex Sans (--font-body)',
        'Everything that is read: 14px by default, 12px for remarks (.small), 600 for what a control says.',
        h(
          'div',
          { class: 'card sb-panel sb-col' },
          h('span', { style: 'font: 600 20px/1.2 var(--font-body)', text: LINE }),
          h('span', { style: 'font: 500 14px/1.4 var(--font-body)', text: LINE }),
          h('span', { text: LINE }),
          h('span', { class: 'muted', text: `${LINE} (.muted)` }),
          h('span', { class: 'muted small', text: `${LINE} (.muted .small)` }),
        ),
      ),
    ),
};
