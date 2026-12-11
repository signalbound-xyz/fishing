import type { Meta, StoryObj } from '@storybook/html-vite';
import { fn } from 'storybook/test';
import { col, onCard, page, part, row } from '../../.storybook/blocks';
import { button, linkButton, setBusy, textButton, textLink, type ButtonOpts } from './button';
import { icon } from './dom';

const meta: Meta<ButtonOpts> = {
  title: 'Kit/Button',
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'primary', 'gold', 'ghost', 'danger'] },
    size: { control: 'inline-radio', options: ['sm', 'md', 'lg'] },
    busy: { control: 'boolean' },
    disabled: { control: 'boolean' },
    text: { control: 'text' },
    title: { control: 'text' },
  },
};
export default meta;
type Story = StoryObj<ButtonOpts>;

/** Change the options in the Controls panel. */
export const Playground: Story = {
  args: { text: 'Buy rod', variant: 'primary', size: 'md', busy: false, disabled: false, title: '', onclick: fn() },
  render: (a) => button({ ...a, title: a.title || undefined }),
};

export const Variants: Story = {
  render: () =>
    page(
      part(
        'Variants',
        'One primary button per block: the action the block is about. Gold is the same for a prize. Danger takes something away. Ghost must not draw the eye.',
        onCard(
          row(
            button({ text: 'Default' }),
            button({ text: 'Primary', variant: 'primary' }),
            button({ text: 'Gold', variant: 'gold' }),
            button({ text: 'Ghost', variant: 'ghost' }),
            button({ text: 'Danger', variant: 'danger' }),
          ),
        ),
      ),
      part(
        'Sizes',
        'sm for rows, lists and toolbars; md by default; lg for the one action of a page (Cast).',
        onCard(
          col(
            row(button({ text: 'Small', size: 'sm' }), button({ text: 'Medium' }), button({ text: 'Large', size: 'lg' })),
            row(button({ text: 'Small', size: 'sm', variant: 'primary' }), button({ text: 'Medium', variant: 'primary' }), button({ text: 'Cast', size: 'lg', variant: 'primary' })),
            row(button({ text: 'Small', size: 'sm', variant: 'gold' }), button({ text: 'Medium', variant: 'gold' }), button({ text: 'Cast for the hunt', size: 'lg', variant: 'gold' })),
          ),
        ),
      ),
    ),
};

export const States: Story = {
  render: () => {
    const wait = button({
      text: 'Press me',
      variant: 'primary',
      onclick: () => {
        wait.textContent = 'Buying…';
        setBusy(wait, true);
        setTimeout(() => {
          setBusy(wait, false);
          wait.disabled = false;
          wait.textContent = 'Press me';
        }, 1600);
      },
    });
    const sw = button({ text: 'Only saved', pressed: false, size: 'sm', onclick: () => sw.setAttribute('aria-pressed', String(sw.getAttribute('aria-pressed') !== 'true')) });
    return page(
      part('Disabled', 'The action is not allowed now. Say why in a hint: a disabled button shows its hint too.', onCard(row(button({ text: 'Default', disabled: true }), button({ text: 'Primary', variant: 'primary', disabled: true, title: 'Not enough PEARL' }), button({ text: 'Gold', variant: 'gold', disabled: true }), button({ text: 'Danger', variant: 'danger', disabled: true })))),
      part(
        'On its way',
        'While a transaction is out the button keeps its place, turns a square and cannot be pressed again. The text says what is happening.',
        onCard(row(button({ text: 'Buying…', busy: true }), button({ text: 'Buying…', variant: 'primary', busy: true }), button({ text: 'Claiming…', variant: 'gold', busy: true }), button({ text: 'Saving…', size: 'sm', busy: true }), wait)),
      ),
      part('A switch', 'A button that stays on: the option "pressed" sets aria-pressed.', onCard(row(sw, button({ text: 'On', pressed: true, size: 'sm' }), button({ text: 'Off', pressed: false, size: 'sm' })))),
    );
  },
};

export const WithIcon: Story = {
  render: () =>
    onCard(
      row(
        button({ text: 'Settings' }, icon('gear')),
        button({ text: '120', variant: 'primary' }, icon('pearl')),
        button({ size: 'sm', title: 'Sound', attrs: { 'aria-label': 'Sound' } }, icon('volume-2')),
      ),
    ),
};

export const Links: Story = {
  render: () =>
    page(
      part(
        'A link drawn as a button',
        'For going somewhere. A button is for doing something.',
        onCard(row(linkButton({ href: '#/room', text: 'Open My Trophy Room' }), linkButton({ href: '#/hunt', text: 'To the hunt', variant: 'gold' }), linkButton({ href: 'https://testnet.fluentscan.xyz', external: true, text: 'Explorer ↗', size: 'sm' }))),
      ),
      part('A link in text', 'textLink(): beside a heading or inside a sentence. An outside one opens in a new tab.', onCard(col(textLink({ href: '#/tackle', text: 'Tackle shop →' }), textLink({ href: 'https://testnet.fluentscan.xyz', text: 'Contract 0x1234…abcd ↗', external: true, class: 'small' })))),
      part(
        'An action that reads as a link',
        'Small enough not to be a button: "Skip tips", "How scores are counted".',
        onCard(col(textButton({ text: 'How scores are counted', expanded: false, onclick: fn() }), h_sentence())),
      ),
    ),
};

function h_sentence(): HTMLElement {
  const p = document.createElement('p');
  p.style.margin = '0';
  p.append('Your room is not up to date. ', textButton({ text: 'Publish it', inline: true, onclick: fn() }), ' to show the new trophies.');
  return p;
}
