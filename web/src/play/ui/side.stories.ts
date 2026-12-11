import type { Meta, StoryObj } from '@storybook/html-vite';
import { newcomer } from '../../../.storybook/fixtures';
import { collection, daily, enter, keepnet, sidePanel } from '../../../.storybook/game';

/**
 * What stands beside the water, behind the three tabs of the pond's right column: the keepnet, the day's
 * challenges and the collection. Each is the real panel, on a made-up save: selling, saving and claiming work.
 */
const meta: Meta = { title: 'Game/Pond panels', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

export const Keepnet: Story = {
  render: (_, ctx) => {
    enter(ctx.id);
    return sidePanel(keepnet());
  },
};

export const EmptyKeepnet: Story = {
  name: 'Keepnet: nothing caught yet',
  render: (_, ctx) => {
    enter(ctx.id, { save: newcomer });
    return sidePanel(keepnet());
  },
};

export const Daily: Story = {
  name: 'Daily challenges',
  render: (_, ctx) => {
    enter(ctx.id);
    return sidePanel(daily());
  },
};

export const Species: Story = {
  name: 'Collection: species',
  render: (_, ctx) => {
    enter(ctx.id);
    return sidePanel(collection('species'));
  },
};

export const SpecialFish: Story = {
  name: 'Collection: special fish',
  render: (_, ctx) => {
    enter(ctx.id);
    return sidePanel(collection('special'));
  },
};

export const Achievements: Story = {
  name: 'Collection: achievements',
  render: (_, ctx) => {
    enter(ctx.id);
    return sidePanel(collection('achievements'));
  },
};

export const NewCollection: Story = {
  name: 'Collection: nothing discovered yet',
  render: (_, ctx) => {
    enter(ctx.id, { save: newcomer });
    return sidePanel(collection('species'));
  },
};
