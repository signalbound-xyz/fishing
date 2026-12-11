import type { Meta, StoryObj } from '@storybook/html-vite';
import { onCard, page, part, row } from '../../../.storybook/blocks';
import { enter, live } from '../../../.storybook/game';
import { LOCATIONS, QUALITIES, SPECIES } from '../../game/content';
import { DIFFICULTIES } from '../../game/week';
import { LURES, RODS } from '../../tackle/catalog';
import { lureSprite, rodSprite } from '../../tackle/sprites';
import { button } from '../../ui/button';
import { h } from '../../ui/dom';
import { fishArt } from '../fishSprite';
import { getSave } from '../state';
import { difficultyTag, pearl, qualityTag, rarityTag } from './fmt';
import { masteryBadge } from './masteryBadge';
import { showPrizeReveal } from './prize';
import { frame, trophyOf } from './trophyRoom';
import { weekDetails } from './weekLog';

/**
 * The small things the game's pages are put together from: the fish and the tackle as they are drawn, the tags a
 * catch wears, a framed trophy, the bottle's reveal.
 */
const meta: Meta = { title: 'Game/Parts' };
export default meta;
type Story = StoryObj;

const tile = (art: Element, name: string, ...under: (HTMLElement | string | null)[]): HTMLElement => h('div', { class: 'card sb-tile' }, art, h('span', { class: 'sb-tile-name', text: name }), ...under);

export const Fish: Story = {
  name: 'Fish',
  render: () =>
    page(
      part(
        'Every species',
        'Drawn from its id by play/fishSprite.ts. `fishArt` is the framed square a card shows it in.',
        h(
          'div',
          { class: 'sb-tiles' },
          SPECIES.map((sp) => tile(fishArt(sp.id), sp.name, rarityTag(sp.rarity))),
        ),
      ),
      part('Not discovered yet', 'A species the player has not landed is a dark shape with no name.', h('div', { class: 'sb-tiles' }, tile(fishArt(4, { silhouette: true }), '???'), tile(fishArt(11, { silhouette: true }), '???'))),
    ),
};

export const Tags: Story = {
  name: 'Tags of a catch',
  render: () =>
    page(
      part('Rarity', 'play/ui/fmt.ts `rarityTag`: the same six colours wherever a fish is named.', row([0, 1, 2, 3, 4, 5].map((r) => rarityTag(r)))),
      part('Quality', '`qualityTag`: how well the fight went, D to S. Hover one for what it does to the price.', row(QUALITIES.map((q) => qualityTag(q)))),
      part('Difficulty', '`difficultyTag`: of a daily challenge and of a hunt, in two sizes.', row(DIFFICULTIES.map((d) => difficultyTag(d))), row(DIFFICULTIES.map((d) => difficultyTag(d, true)))),
    ),
};

export const Mastery: Story = {
  name: 'Mastery badges',
  render: () =>
    page(
      part(
        'A badge for each water',
        'play/ui/masteryBadge.ts. From left to right: not fished yet, started, then the three tiers.',
        ...LOCATIONS.map((loc) => row(h('span', { style: 'min-width: 130px', text: loc.name }), masteryBadge(loc.id, 0, 3), masteryBadge(loc.id, 0, 3, true), masteryBadge(loc.id, 1, 3), masteryBadge(loc.id, 2, 3), masteryBadge(loc.id, 3, 3))),
      ),
    ),
};

export const TackleSprites: Story = {
  name: 'Rods and lures',
  render: () =>
    page(
      part('Rods', 'tackle/sprites.ts `rodSprite`.', h('div', { class: 'sb-tiles' }, RODS.map((r) => tile(h('div', { class: 'tk-well' }, rodSprite(r.id, r.name)), r.name, h('span', { class: 'muted small', text: r.price ? `${pearl(r.price)} PEARL` : 'the first rod' }))))),
      part('Lures', '`lureSprite`.', h('div', { class: 'sb-tiles' }, LURES.map((l) => tile(h('div', { class: 'tk-well' }, lureSprite(l.id, l.name)), l.name, h('span', { class: 'muted small', text: `${pearl(l.price)} PEARL` }))))),
    ),
};

export const Trophies: Story = {
  name: 'Framed trophies',
  render: (_, ctx) => {
    enter(ctx.id);
    const s = getSave();
    const saved = s.fish.filter((f) => f.isFavorite).map((f) => trophyOf(s, f));
    return page(
      part('In somebody else’s room', 'play/ui/trophyRoom.ts `frame(trophy)`: a picture. The colour of the frame is the rarity; a record wears a medal.', h('div', { class: 'sb-frames' }, saved.map((t) => frame(t)))),
      part('In the player’s own room', '`frame(trophy, onRemove, true)`: the picture opens the details of the fish, and the frame can be taken down.', h('div', { class: 'sb-frames' }, saved.slice(0, 3).map((t) => frame(t, () => undefined, true)))),
    );
  },
};

export const WeekLog: Story = {
  name: 'Table: the week’s catches',
  render: (_, ctx) => {
    enter(ctx.id);
    return page(part('The catches that count this week, and the weeks before', 'play/ui/weekLog.ts `weekDetails()`, as My Stats shows it under “This week”.', onCard(live(() => weekDetails()))));
  },
};

let stopPrize: (() => void) | null = null;
export const Prize: Story = {
  name: 'The bottle: prize reveal',
  render: () => {
    const overlay = h('div', { class: 'scene-overlay' });
    const play = (): void => {
      stopPrize?.();
      overlay.classList.remove('hidden');
      stopPrize = showPrizeReveal(overlay, 50, {
        note: 'Not a fish at all: there are tokens inside. Local game: the balance is stored in this browser.',
        onClose: () => {
          stopPrize?.();
          stopPrize = null;
          overlay.replaceChildren();
          overlay.classList.add('hidden');
        },
      });
    };
    play();
    return h('div', null, h('div', { class: 'scene sb-water' }, overlay), h('div', { class: 'sb-block' }, button({ text: 'Play it again', onclick: play })));
  },
};
