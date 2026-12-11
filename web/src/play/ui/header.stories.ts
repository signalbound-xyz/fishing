import type { Meta, StoryObj } from '@storybook/html-vite';
import { newcomer, spent } from '../../../.storybook/fixtures';
import { enter, header } from '../../../.storybook/game';
import { part, page } from '../../../.storybook/blocks';
import { button } from '../../ui/button';
import { h } from '../../ui/dom';
import { celebrateLevel } from './levelup';

/**
 * The game's header: the brand and the five pages, the player's numbers (level, energy, PEARL, BLEND), then sound,
 * settings and the account. In the local game there is no sign-in, so the account is the local angler's.
 */
const meta: Meta = { title: 'Game/Header', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

export const Player: Story = {
  name: 'An angler of three weeks',
  render: (_, ctx) => {
    enter(ctx.id);
    return header();
  },
};

export const Newcomer: Story = {
  name: 'A first visit',
  render: (_, ctx) => {
    enter(ctx.id, { save: newcomer });
    return header();
  },
};

export const Spent: Story = {
  name: 'No energy left',
  render: (_, ctx) => {
    enter(ctx.id, { save: spent });
    return header();
  },
};

export const LevelUp: Story = {
  name: 'A new level',
  render: (_, ctx) => {
    enter(ctx.id);
    return h(
      'div',
      null,
      header(),
      h('div', { style: 'padding: 20px' }, page(part('A new level', 'The level block lights up and throws confetti for a few seconds: what a catch that brings a level does.', button({ text: 'Reach a new level', variant: 'primary', onclick: celebrateLevel })))),
    );
  },
};
