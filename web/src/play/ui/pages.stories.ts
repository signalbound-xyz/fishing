import type { Meta, StoryObj } from '@storybook/html-vite';
import { newcomer } from '../../../.storybook/fixtures';
import { enter, header, landing, leaderboard, myStats, screen, tackleShop, trophyRoom } from '../../../.storybook/game';

/**
 * The game's other pages, each under the header as the game shows it. The local game on a made-up save: what a
 * page reads from the contracts in the real game (the week's anglers, a room's settings) is the local game's own
 * here, and the page says so where it matters.
 */
const meta: Meta = { title: 'Game/Pages', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

export const TackleShop: Story = {
  name: 'Tackle shop',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/tackle' });
    return screen(header(), tackleShop());
  },
};

export const Leaderboard: Story = {
  name: 'Leaderboard: the week’s table',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/ranks' });
    return screen(header(), leaderboard());
  },
};

export const LeaderboardNoCatch: Story = {
  name: 'Leaderboard: no catch this week',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/ranks', save: newcomer });
    return screen(header(), leaderboard());
  },
};

export const TrophyRoom: Story = {
  name: 'My Room: Trophy Room',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/room' });
    return screen(header(), trophyRoom());
  },
};

export const EmptyTrophyRoom: Story = {
  name: 'My Room: an empty Trophy Room',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/room', save: newcomer });
    return screen(header(), trophyRoom());
  },
};

export const MyStats: Story = {
  name: 'My Room: My Stats',
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/profile' });
    return screen(header(), myStats());
  },
};

export const FrontPage: Story = {
  name: 'Front page',
  render: (_, ctx) => {
    enter(ctx.id, { at: '', hunt: 'monday' });
    return landing();
  },
};
