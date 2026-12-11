import type { Meta, StoryObj } from '@storybook/html-vite';
import { onCard, page, part, row } from '../../.storybook/blocks';
import { badge, rarityTone, type BadgeOpts, type BadgeTone } from './badge';
import { icon } from './dom';

const TONES: BadgeTone[] = ['neutral', 'ok', 'warn', 'danger', 'accent', 'info', 'gold', 'blend', 'pearl', 'dim'];
const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];

const meta: Meta<BadgeOpts & { text: string }> = {
  title: 'Kit/Badge',
  argTypes: {
    tone: { control: 'select', options: [...TONES, 'r0', 'r1', 'r2', 'r3', 'r4', 'r5'] },
    solid: { control: 'boolean' },
    small: { control: 'boolean' },
    text: { control: 'text' },
  },
};
export default meta;
type Story = StoryObj<BadgeOpts & { text: string }>;

export const Playground: Story = {
  args: { text: 'Open', tone: 'ok', solid: false, small: false },
  render: ({ text, ...o }) => badge(text, o),
};

export const Tones: Story = {
  render: () =>
    page(
      part('Tones', 'A short label for a state or a kind. The tone says which: ok, warn and danger for how things stand, gold for a prize, blend and pearl for the two currencies.', onCard(row(TONES.map((t) => badge(t, { tone: t }))))),
      part('Solid', 'Filled: for the one label of a card that must be seen first (difficulty, "you").', onCard(row(TONES.filter((t) => t !== 'neutral' && t !== 'dim').map((t) => badge(t, { tone: t, solid: true }))))),
      part('Small', 'Inside rows and tiles.', onCard(row(TONES.map((t) => badge(t, { tone: t, small: true })), badge('you', { tone: 'gold', solid: true, small: true })))),
    ),
};

export const Rarity: Story = {
  render: () =>
    page(
      part('Rarity', 'The six rarities of a fish, by number: rarityTone(n). In the game: rarityTag(n).', onCard(row(RARITY.map((name, i) => badge(name, { tone: rarityTone(i) }))))),
      part('Difficulty', 'Easy, Medium and Hard look the same on a daily challenge and on a hunt. In the game: difficultyTag(level).', onCard(row(badge('Easy', { tone: 'ok', solid: true }), badge('Medium', { tone: 'warn', solid: true }), badge('Hard', { tone: 'danger', solid: true })))),
      part('With an icon', null, onCard(row(badge('1 BLEND = 2,400 PEARL', { tone: 'pearl' }, icon('pearl')), badge('Locked', { tone: 'dim' }, icon('lock'))))),
    ),
};
