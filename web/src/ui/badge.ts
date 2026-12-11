/**
 * A small label that states a fact about the thing beside it: a rarity, a status, a kind. One builder for all of
 * them, so that "Epic", "In progress" and "Demo" are the same object in different colours.
 * The look is in styles/kit.css (`.badge`); the catalogue is in Storybook (Kit / Badge).
 */
import { h } from './dom';

/**
 * What the colour says. `neutral` says nothing; `ok` is live or done, `warn` asks for attention, `danger` is a
 * problem, `accent` is the player's own or upcoming, `info` is the chain, `gold` is a prize, `blend` is BLEND, `pearl` is PEARL,
 * `dim` is over. `r0`…`r5` are the rarities, common to mythic.
 */
export type BadgeTone = 'neutral' | 'ok' | 'warn' | 'danger' | 'accent' | 'info' | 'gold' | 'blend' | 'pearl' | 'dim' | 'r0' | 'r1' | 'r2' | 'r3' | 'r4' | 'r5';

export interface BadgeOpts {
  tone?: BadgeTone;
  /** Filled with the tone's colour: for the one state that should be seen first ("Live", "In progress"). */
  solid?: boolean;
  /** For tight places: a tile's corner, a row of a list. */
  small?: boolean;
  title?: string;
  class?: string;
  attrs?: Record<string, string>;
}

export function badgeClass(o: BadgeOpts = {}): string {
  const tone = o.tone && o.tone !== 'neutral' ? ` badge-${o.tone}` : '';
  return `badge${tone}${o.solid ? ' badge-solid' : ''}${o.small ? ' badge-sm' : ''}${o.class ? ` ${o.class}` : ''}`;
}

export function badge(text: string, o: BadgeOpts = {}, ...children: (Node | string | null | false)[]): HTMLElement {
  return h('span', { class: badgeClass(o), title: o.title, attrs: o.attrs }, ...children, text);
}

/** The rarity of a fish or a piece of tackle, by its index (0 common … 5 mythic). */
export const rarityTone = (rarity: number): BadgeTone => `r${Math.max(0, Math.min(5, rarity))}` as BadgeTone;
