import { RARITY_NAMES } from '../../i18n';
import { DIFFICULTY_LABEL, type Difficulty } from '../../game/week';
import { badge, rarityTone, type BadgeTone } from '../../ui/badge';
import { h } from '../../ui/dom';
import type { Quality } from '../../game/types';

export const pearl = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The rarity of a fish, as a badge in the rarity's colour. */
export const rarityTag = (r: number): HTMLElement => badge(RARITY_NAMES[r] ?? '', { tone: rarityTone(r), class: 'rarity' });

const QUALITY_TITLE: Record<Quality, string> = {
  S: 'Perfect fight: ×1.3 price and score',
  A: 'Great fight: ×1.15 price and score',
  B: 'Good fight: base price and score',
  C: 'Rough fight: ×0.9 price and score',
  D: 'Barely landed: ×0.8 price and score',
};
export const qualityTag = (q: Quality): HTMLElement => h('span', { class: `qual q-${q}`, text: q, title: `Quality ${q}. ${QUALITY_TITLE[q]}` });

export function ago(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86_400);
  const hh = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${hh}h`;
  if (hh > 0) return `${hh}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

const DIFFICULTY_TONE: Record<Difficulty, BadgeTone> = { easy: 'ok', medium: 'warn', hard: 'danger' };
/** How hard a challenge or a hunt is: the same three words in the same three colours wherever it is said. */
export const difficultyTag = (level: Difficulty, small = false): HTMLElement => badge(DIFFICULTY_LABEL[level], { tone: DIFFICULTY_TONE[level], solid: true, small, class: 'difficulty' });
