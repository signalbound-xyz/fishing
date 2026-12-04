/**
 * The game HUD of the header: level with its XP bar, PEARL, energy with its bar and timer, and Refill when there
 * is something to refill. BLEND is not here: it is not spent at the water, and its balance is on the Tackle page.
 *
 * The numbers keep their place while they change: digits are tabular, the timer has a fixed width, and while the
 * player's state is on its way the same boxes are drawn blank in the size the last signed-in header had.
 */
import { energyCountdown, energyNow, refillPrice } from '../../game/actions';
import { TUNING } from '../../game/content';
import { levelOf, xpForLevel } from '../../game/economy';
import { compactAmount, exactAmount, isCompacted } from '../../game/hud';
import { emit, state } from '../../store';
import { confirmDialog } from '../../ui/confirm';
import { fmtCountdown, h, icon, segBar } from '../../ui/dom';
import { CHAIN, ops } from '../ops';
import { getSave } from '../state';
import { pearl } from './fmt';
import { levelShow } from './levelup';

let regenEl: HTMLElement | null = null;
/** The refill is on its way (a transaction on the contracts): the button waits, a second click would fail. */
let refilling = false;
export const hudBusy = (): boolean => refilling;

/**
 * The shape of the last signed-in header (how long the numbers were, whether Refill was there), remembered in
 * this browser so the blank blocks of a loading header are the right size and nothing jumps when the numbers come.
 */
interface Shape {
  refill: boolean;
  level: number;
  pearl: number;
}
const SHAPE_KEY = 'onchain-fishing:header-shape';
const DEFAULT_SHAPE: Shape = { refill: true, level: 1, pearl: 3 };

function recallShape(): Shape | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SHAPE_KEY) ?? 'null');
    if (!v || typeof v !== 'object') return null;
    const o = v as Record<string, unknown>;
    const len = (x: unknown, d: number): number => (typeof x === 'number' && x >= 1 && x <= 12 ? Math.floor(x) : d);
    // a shape stored by an older build has more fields than this: they are ignored
    return { refill: o.refill === true, level: len(o.level, 1), pearl: len(o.pearl, 3) };
  } catch {
    return null;
  }
}
/** Null: this browser was signed out last time, so a page that opens signed out has nothing to wait for. */
let shape: Shape | null = CHAIN ? recallShape() : null;
/** This browser was signed in the last time the game was open in it. */
export const rememberedPlayer = (): boolean => shape !== null;

function rememberShape(next: Shape | null): void {
  if (JSON.stringify(next) === JSON.stringify(shape)) return;
  shape = next;
  try {
    if (next) localStorage.setItem(SHAPE_KEY, JSON.stringify(next));
    else localStorage.removeItem(SHAPE_KEY);
  } catch {
    /* storage is blocked: the blocks are drawn in the default size next time */
  }
}

/** Once a second: the timer of the next energy point, written in place. */
export function tickHud(): void {
  if (!regenEl) return;
  const left = energyCountdown(getSave(), Date.now());
  const text = left === 0 ? 'full' : `+1 in ${fmtCountdown(left)}`;
  // written only when it changed: a full bar is not touched once a second
  if (regenEl.textContent !== text) regenEl.textContent = text;
}

/** Refill costs PEARL and cannot be undone, so one click is not enough: the player sees the price and agrees to it. */
async function askRefill(): Promise<void> {
  if (refilling) return;
  const s = getSave();
  const now = Date.now();
  const price = refillPrice(s, now);
  const left = Math.floor(s.pearl) - price;
  const yes = await confirmDialog({
    title: 'Refill energy?',
    rows: [
      ['Energy', `${energyNow(s, now)} → ${TUNING.maxEnergy}`],
      ['Price', `${pearl(price)} PEARL`],
      ['PEARL left', pearl(left)],
    ],
    note: `The next refill today will cost ${pearl(price * TUNING.refillGrowth)} PEARL. The price returns to ${pearl(TUNING.refillPrice)} at midnight UTC.`,
    confirm: `Refill · ${pearl(price)}`,
  });
  if (!yes || refilling) return;
  refilling = true;
  emit();
  void ops.refillEnergy().finally(() => {
    refilling = false;
    emit();
  });
}

const group = (busy: boolean, ...kids: (HTMLElement | null)[]): HTMLElement =>
  h('div', { class: 'hud', attrs: { role: 'group', 'aria-label': busy ? 'Loading your game' : 'Your game', ...(busy ? { 'aria-busy': 'true' } : {}) } }, ...kids);

/** The HUD while the player's state loads: the same boxes with blank blocks for everything that is not known yet. */
export function loadingHud(): HTMLElement {
  regenEl = null;
  const sh = shape ?? DEFAULT_SHAPE;
  const blank = (n: number): string => '0'.repeat(n);
  return group(
    true,
    h('div', { class: 'stat hud-level' }, h('span', { class: 'k skel', text: `Level ${blank(sh.level)}` }), segBar(0, 1, 8, 'xp skel')),
    h('div', { class: 'stat hud-pearl' }, h('span', { class: 'hud-ico skel' }), h('span', { class: 'v skel', text: blank(sh.pearl) })),
    h(
      'div',
      { class: 'stat energy hud-energy' },
      h('div', { class: 'hud-en-top' }, h('span', { class: 'v skel', text: `00/${TUNING.maxEnergy}` }), h('span', { class: 'regen skel', text: sh.refill ? '+1 in 00:00' : 'full' })),
      segBar(0, 1, 10, 'en skel'),
    ),
    sh.refill ? h('button', { class: 'btn btn-sm hud-refill skel', text: 'Refill · 100', disabled: true }) : null,
  );
}

/** Nobody is signed in on the contracts, and nobody is expected: the next loading header has nothing to imitate. */
export function forgetHudShape(): void {
  rememberShape(null);
}

export function playerHud(now: number): HTMLElement {
  const s = getSave();
  const level = levelOf(s.xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  const energy = energyNow(s, now);
  const price = refillPrice(s, now);
  const show = levelShow(now);
  const held = Math.floor(s.pearl);
  const short = compactAmount(held);
  regenEl = h('span', { class: 'regen' });
  tickHud();
  if (CHAIN && state.wallet) rememberShape({ refill: energy < TUNING.maxEnergy, level: String(level).length, pearl: short.length });
  const poor = s.pearl < price;
  const every = Math.round(TUNING.energyRegenSeconds / 60);
  return group(
    false,
    h(
      'div',
      // a new level: the block is lit for a moment (levelup.ts); the delay keeps the animation in step across re-renders
      { class: show === null ? 'stat hud-level' : 'stat hud-level levelup', style: show === null ? undefined : `--lvl-t:-${show}ms`, title: `Level ${level} · ${s.xp} XP · ${to - s.xp} to level ${level + 1}` },
      h('span', { class: 'k' }, h('span', { class: 'hud-long', text: 'Level ' }), h('span', { class: 'hud-short', text: 'Lv ' }), String(level)),
      segBar(s.xp - from, to - from, 8, 'xp'),
    ),
    h(
      'div',
      // a large balance is shortened; the exact one is in the hint and in what a screen reader says
      { class: 'stat hud-pearl', title: isCompacted(held) ? `${exactAmount(held)} PEARL exactly` : 'PEARL: earned by selling fish, spent on tackle and refills', attrs: { 'aria-label': `${exactAmount(held)} PEARL` } },
      h('span', { class: 'hud-ico' }, icon('pearl')),
      h('span', { class: 'v pearl', text: short }),
    ),
    h(
      'div',
      { class: 'stat energy hud-energy', title: `Energy ${energy} of ${TUNING.maxEnergy}. One point comes back every ${every === 1 ? 'minute' : `${every} minutes`}.`, attrs: { 'aria-label': `Energy ${energy} of ${TUNING.maxEnergy}` } },
      h('div', { class: 'hud-en-top' }, h('span', { class: 'hud-ico' }, icon('bolt')), h('span', { class: 'v', text: `${energy}/${TUNING.maxEnergy}` }), regenEl),
      segBar(energy, TUNING.maxEnergy, 10, 'en'),
    ),
    energy < TUNING.maxEnergy
      ? h(
          'button',
          {
            class: `btn btn-sm hud-refill${refilling ? ' busy' : ''}`,
            title: refilling
              ? 'Waiting for the transaction'
              : poor
                ? `Not enough PEARL: a refill costs ${pearl(price)} now.`
                : 'Fills energy to the maximum. Each further refill on the same day costs twice as much.',
            disabled: refilling || poor,
            attrs: { type: 'button', id: 'hud-refill', 'aria-label': refilling ? 'Refilling energy' : `Refill energy for ${pearl(price)} PEARL` },
            onclick: () => void askRefill(),
          },
          refilling ? 'Refilling…' : [h('span', { class: 'hud-long', text: 'Refill · ' }), h('span', { class: 'hud-short', text: '+ ' }), pearl(price)],
        )
      : null,
  );
}
