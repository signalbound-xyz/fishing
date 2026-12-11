/**
 * The landing page: what the game is, in one screen, and the way in. It is what a visitor sees on entering the
 * site with no page in the address; every page of the game keeps its own address and opens directly.
 *
 * The page is a cast. On top, the game's own water scene plays a cast by itself, from the throw to the fish on
 * the pier, one water after another. Below it the page goes under the surface along the fishing line: the three
 * things a player does are knots on the line, the rarities are what swims beside it, and the season's prize fish
 * is on the hook at its end. Nothing here belongs to a player, so it needs no sign-in and waits for none.
 */
import { LOCATIONS, SPECIES } from '../../game/content';
import { sceneCues } from '../../audio';
import { WaterScene, type Phase } from '../../scene';
import { h, icon, mount, sigOf } from '../../ui/dom';
import { fishSprite } from '../fishSprite';
import { HUNT_DEPLOYED, hunts, statusNow } from '../hunt';
import { CHAIN } from '../ops';
import { rarityTag } from './fmt';
import { onUtilChange, quickMute, settingsButton } from './settingsMenu';
import { buttonClass } from '../../ui/button';
import { badge } from '../../ui/badge';

/** The landing is the address with no page in it; the pond is `#/`. */
export const atLanding = (): boolean => location.hash === '' || location.hash === '#';

const blend = (n: number): string => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
/**
 * The way in, when the game takes signed-in players only: opens the sign-in, and says which page of the game to
 * open once the player is in. Null: the game is open to all, and the links below simply lead there.
 */
let signIn: ((page: string) => void) | null = null;
/** A link into the game that asks for the sign-in first where one is needed. */
const into = (page: string): { attrs: { href: string }; onclick?: (e: Event) => void } => ({
  attrs: { href: page },
  ...(signIn
    ? {
        onclick: (e: Event) => {
          e.preventDefault();
          signIn?.(page);
        },
      }
    : {}),
});
const enter = (cls = ''): HTMLElement => {
  const label = ['Catch the fish', h('span', { class: 'ld-arrow', text: '→', attrs: { 'aria-hidden': 'true' } })];
  const klass = buttonClass({ variant: 'primary', size: 'lg', class: `ld-enter ${cls}`.trim() }, true);
  return h('a', { class: klass, ...(signIn ? { title: 'Sign in with a Fluent ID or connect a wallet' } : {}), ...into('#/') }, ...label);
};

// ------------------------------------------------------------------ the cast that plays by itself

/** One cast, as the scene shows it: how long each part lasts and what the label under it says. */
const DEMO: { phase: Phase; ms: number; text: string }[] = [
  { phase: 'idle', ms: 1100, text: 'Ready to cast' },
  { phase: 'casting', ms: 1300, text: 'The line is out' },
  { phase: 'waiting', ms: 2600, text: 'Waiting for a bite' },
  { phase: 'bite', ms: 850, text: 'Bite! Hook it' },
  { phase: 'reeling', ms: 2600, text: 'Reeling in' },
  { phase: 'caught', ms: 2600, text: 'Landed' },
];

/** A fish of that water, picked by the pool's own weights: what the demo cast "lands". */
function fishOf(water: number): number {
  const pool = LOCATIONS[water].pool.filter(([id]) => !SPECIES[id]?.hidden);
  let roll = Math.random() * pool.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of pool) if ((roll -= w) <= 0) return id;
  return pool[0]?.[0] ?? 0;
}

function stage(): { el: HTMLElement; wake: () => void } {
  const canvas = h('canvas', { class: 'water', attrs: { 'aria-hidden': 'true' } });
  const where = h('b');
  const what = h('span');
  const label = h('div', { class: 'ld-now', attrs: { 'aria-hidden': 'true' } }, where, what);
  const el = h('div', { class: 'ld-stage' }, canvas, label);

  let scene: WaterScene | null = null;
  let water = 0;
  let step = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const play = (): void => {
    timer = null;
    // nobody is looking: the cast waits where it is, and `wake` starts it again
    if (!scene || !atLanding() || document.visibilityState !== 'visible') return;
    const d = DEMO[step];
    if (step === 0) scene.setSpot(water);
    scene.setPhase(d.phase);
    where.textContent = LOCATIONS[water].name;
    if (d.phase === 'caught') {
      const id = fishOf(water);
      what.replaceChildren(`${d.text}: ${SPECIES[id].name} `, rarityTag(SPECIES[id].rarity));
    } else what.textContent = d.text;
    step = (step + 1) % DEMO.length;
    if (step === 0) water = (water + 1) % LOCATIONS.length;
    timer = setTimeout(play, d.ms);
  };

  const wake = (): void => {
    // the scene is made when the landing is first looked at: a page opened by its own address never pays for it
    if (!scene) {
      scene = new WaterScene(canvas);
      // the cast shown here is heard like one in the game, as soon as the browser lets the page make sound (at
      // once for a visitor it already allows, with the first press of anything for everybody else), and while
      // the scene is in front of the visitor
      scene.onCue = sceneCues(1, () => window.scrollY < window.innerHeight * 0.6);
    }
    if (still) {
      where.textContent = LOCATIONS[0].name;
      what.textContent = DEMO[2].text;
      scene.setPhase('waiting');
      return;
    }
    if (timer === null) play();
  };
  document.addEventListener('visibilitychange', () => atLanding() && wake());
  return { el, wake };
}

// ------------------------------------------------------------------ under the surface

function knot(n: string, title: string, text: string): HTMLElement {
  return h('li', { class: 'ld-knot' }, h('span', { class: 'ld-dot', attrs: { 'aria-hidden': 'true' } }), h('h3', null, h('span', { class: 'ld-n', text: n }), title), h('p', { text }));
}

/** One fish of every rarity, from the shallows down. */
function ladder(): HTMLElement {
  const rungs = [0, 1, 2, 3, 4, 5]
    .map((r) => SPECIES.find((s) => s.rarity === r && !s.hidden))
    .filter((s): s is (typeof SPECIES)[number] => !!s)
    .map((s) => {
      const art = fishSprite(s.id);
      art.setAttribute('aria-hidden', 'true');
      return h('li', { class: 'ld-rung' }, art, rarityTag(s.rarity), h('span', { class: 'ld-rung-name', text: s.name }));
    });
  return h(
    'div',
    { class: 'ld-ladder' },
    h('h2', { text: 'What swims below' }),
    h('p', { class: 'ld-sub', text: `${SPECIES.length} species in six rarities. The rarer the fish, the harder the fight.` }),
    h('ul', { class: 'ld-rungs' }, rungs),
  );
}

/** The end of the line: the season's prize fish if a season is on, and the way in. */
function hookEnd(): HTMLElement {
  const s = CHAIN && HUNT_DEPLOYED && hunts.loaded ? (hunts.list.find((x) => statusNow(x) === 'active') ?? hunts.list.find((x) => statusNow(x) === 'upcoming')) : undefined;
  const prize = s && s.sponsor ? s : null;
  const live = !!prize && statusNow(prize) === 'active';
  const art = prize ? fishSprite(prize.speciesId) : null;
  art?.setAttribute('aria-hidden', 'true');
  return h(
    'div',
    { class: 'ld-end' },
    h('span', { class: 'ld-hook', attrs: { 'aria-hidden': 'true' } }),
    prize
      ? h(
          'a',
          { class: 'ld-prize', ...into('#/hunt') },
          art,
          h(
            'span',
            { class: 'ld-prize-text' },
            badge(live ? 'Season Hunt · live' : 'Season Hunt · soon', { tone: live ? 'ok' : 'gold', solid: live, class: 'ld-pill' }),
            h('b', { text: prize.name }),
            h('span', { text: `${blend(prize.prize)} BLEND to the first angler who hooks the ${SPECIES[prize.speciesId]?.name ?? 'prize fish'}${hunts.landingRule === true ? ' and lands the catch of that cast' : ''}.` }),
          ),
          h('span', { class: 'ld-go', text: 'See the hunt →' }),
        )
      : h('p', { class: 'ld-sub', text: 'On the hook: whatever bites. Every catch is decided and stored onchain.' }),
    enter(),
  );
}

function deep(): HTMLElement {
  const drift = ['Roach', 'Mirror Carp', 'Moon Eel', 'Lantern Pike', 'Amber Sturgeon']
    .map((name) => SPECIES.findIndex((s) => s.name === name))
    .filter((id) => id >= 0)
    .map((id, i) => {
      const svg = fishSprite(id, { silhouette: true });
      svg.classList.add('ld-drift', `d${i}`);
      svg.setAttribute('aria-hidden', 'true');
      return svg;
    });
  return h(
    'section',
    { class: 'ld-deep' },
    drift,
    h(
      'div',
      { class: 'ld-wrap' },
      // the line runs the length of this block and ends where the next one begins: at the hook
      h(
        'div',
        { class: 'ld-run' },
        h('span', { class: 'ld-thread', attrs: { 'aria-hidden': 'true' } }),
        h('span', { class: 'ld-kicker', text: 'Follow the line down' }),
        h(
          'ol',
          { class: 'ld-knots' },
          knot('01', 'Pick your water', 'Choose a water, a rod and a lure. Each water has its own fish, and tackle shifts the odds.'),
          knot('02', 'Hook and reel', 'Press Hook! when the float dips, then keep the line tension in the green until the fish is in.'),
          knot('03', 'Keep or sell', 'Your catch lands in the keepnet. Collect it, or sell it for PEARL and buy better tackle.'),
        ),
        ladder(),
      ),
      hookEnd(),
    ),
  );
}

// ------------------------------------------------------------------ the page

export function initLanding(host: HTMLElement, connect: ((page: string) => void) | null = null): () => void {
  signIn = connect;
  const st = stage();
  const top = h(
    'section',
    { class: 'ld-top' },
    st.el,
    h(
      'div',
      { class: 'ld-over' },
      // the game's header comes with the game: here its name stands alone
      h(
        'div',
        { class: 'brand ld-brand' },
        h('span', { class: 'logo' }, icon('bobber')),
        h('span', { class: 'wordmark' }, h('span', { class: 'wm-top', text: 'Onchain' }), h('span', { class: 'wm-main', text: 'Fishing' })),
      ),
      h('h1', null, h('span', { text: 'Cast the line.' }), h('span', { class: 'hi', text: 'Fight the fish.' }), h('span', { text: 'Keep the catch.' })),
      h('p', { class: 'ld-sub', text: `${LOCATIONS.length} waters, ${SPECIES.length} species and one prize fish every season.` }),
      enter(),
      h('span', { class: 'ld-note', text: CHAIN ? 'Runs on Fluent Testnet · sign in with a Fluent ID or your wallet' : 'Local game · no wallet needed' }),
    ),
  );
  // the same two utilities as in the game's header, and the same Settings behind the gear: the scene and the page
  // below follow the light at once, and the sound is one setting for the whole site
  const time = h('div', { class: 'ld-time header-utils', attrs: { role: 'group', 'aria-label': 'Sound and settings' } });
  const tools = (): void => {
    // the keyboard stays on the button whose press caused the redraw
    const at = time.contains(document.activeElement) ? [...time.children].indexOf(document.activeElement as Element) : -1;
    time.replaceChildren(quickMute('landing'), settingsButton('landing'));
    if (at >= 0) (time.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  };
  tools();
  onUtilChange(tools);
  top.append(time);
  const below = h('div', { class: 'ld-below' });
  host.append(top, below);
  // only the end of the line is live (the season on the chain); the scene above is kept across re-renders
  const render = mount(
    below,
    () => {
      const s = hunts.list.find((x) => statusNow(x) === 'active') ?? hunts.list.find((x) => statusNow(x) === 'upcoming');
      return sigOf(hunts.loaded, s?.id, s ? statusNow(s) : null);
    },
    deep,
  );
  return () => {
    if (!atLanding()) return;
    st.wake();
    render();
  };
}
