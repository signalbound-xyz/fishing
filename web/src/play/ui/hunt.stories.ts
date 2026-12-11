import type { Meta, StoryObj } from '@storybook/html-vite';
import { enter, header, screen, seasonHunt } from '../../../.storybook/game';

/**
 * The Season Hunt page on made-up weeks (game/fixtures/weekDemo.ts): one story for each moment of a week, from
 * before it opens to after it is over. The signed-in angler wins some of the hunts, so that the prize and its
 * claim can be seen. Nothing is read from the hunt contract, and a button that would send a transaction says so.
 */
const meta: Meta = { title: 'Game/Season Hunt', parameters: { layout: 'fullscreen' } };
export default meta;
type Story = StoryObj;

const week = (scene: string, name: string): Story => ({
  name,
  render: (_, ctx) => {
    enter(ctx.id, { at: '#/hunt', signedIn: true, hunt: scene });
    return screen(header(), seasonHunt());
  },
});

export const Upcoming = week('upcoming', 'Before the week opens');
export const Monday = week('monday', 'Monday: the first hunt is on');
export const Early = week('early', 'A fish was just hooked');
export const Midweek = week('midweek', 'Midweek: one prize paid');
export const Friday = week('friday', 'Friday: you hooked one');
export const Finalizing = week('finalizing', 'The week is being closed');
export const Over = week('over', 'The week is over');
