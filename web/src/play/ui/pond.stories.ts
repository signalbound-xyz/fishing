import type { Meta, StoryObj } from '@storybook/html-vite';
import { newcomer, spent } from '../../../.storybook/fixtures';
import { enter, header, live, pond, screen, sideColumn } from '../../../.storybook/game';
import { h } from '../../ui/dom';
import { getSave } from '../state';
import { locationPicker, previewCatch, previewMiss, previewNothing, tacklePicker } from './pond';

/**
 * The pond: the water, the cast, and the controls under it. It is the real one, on the local game: Cast casts,
 * a fish bites, Hook! and the reel fight work (Space as well), and the catch lands in the made-up keepnet.
 */
const meta: Meta = { title: 'Game/Pond', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

/** The left column of the pond: the water over its controls. */
function water(): HTMLElement {
  const p = pond();
  return h('main', { class: 'layout sb-one' }, h('div', { class: 'col-left' }, p.scene, p.controls));
}
/** The fish of the keepnet a card is best shown with: the rarest one. */
const bestFish = (): number => {
  const fish = getSave().fish;
  return fish.indexOf([...fish].sort((a, b) => b.rarity - a.rarity || b.weight - a.weight)[0]);
};

export const WholePage: Story = {
  name: 'The whole page',
  render: (_, ctx) => {
    enter(ctx.id);
    previewNothing();
    const p = pond();
    return screen(header(), h('main', { class: 'layout' }, h('div', { class: 'col-left' }, p.scene, p.controls), sideColumn()));
  },
};

export const Fishing: Story = {
  name: 'Water and controls',
  render: (_, ctx) => {
    enter(ctx.id);
    previewNothing();
    return water();
  },
};

export const FirstVisit: Story = {
  name: 'First visit: tips',
  render: (_, ctx) => {
    enter(ctx.id, { save: newcomer });
    previewNothing();
    return water();
  },
};

export const CannotCast: Story = {
  name: 'No energy, broken rod',
  render: (_, ctx) => {
    enter(ctx.id, { save: spent });
    previewNothing();
    return water();
  },
};

export const WithSeasonHunt: Story = {
  name: 'With the Season Hunt strip',
  render: (_, ctx) => {
    enter(ctx.id, { signedIn: true, hunt: 'monday' });
    previewNothing();
    return water();
  },
};

export const Location: Story = {
  name: 'Location picker',
  render: (_, ctx) => {
    enter(ctx.id);
    return h(
      'div',
      { class: 'controls card sb-block' },
      live(() => locationPicker()),
    );
  },
};

export const Tackle: Story = {
  name: 'Tackle picker',
  render: (_, ctx) => {
    enter(ctx.id);
    return h(
      'div',
      { class: 'controls card sb-block' },
      live(() => tacklePicker()),
    );
  },
};

export const CatchCard: Story = {
  name: 'Catch card',
  render: (_, ctx) => {
    enter(ctx.id);
    const el = water();
    previewCatch(bestFish(), { best: true, fight: 'Landed in 14 s · the line held in the green 82% of the time' });
    return el;
  },
};

export const CommonCatch: Story = {
  name: 'Catch card: a common fish',
  render: (_, ctx) => {
    enter(ctx.id);
    const el = water();
    const fish = getSave().fish;
    previewCatch(Math.max(0, fish.findIndex((f) => f.rarity === 0 && !f.isFavorite)));
    return el;
  },
};

export const FirstCatch: Story = {
  name: 'Catch card: the first fish',
  render: (_, ctx) => {
    enter(ctx.id);
    const el = water();
    previewCatch(0, { first: true });
    return el;
  },
};

export const NothingBites: Story = {
  name: 'Nothing bites',
  render: (_, ctx) => {
    enter(ctx.id);
    const el = water();
    previewMiss();
    return el;
  },
};
