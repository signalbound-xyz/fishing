/**
 * The Collection tab: everything the player collects, behind one short row of sections.
 *
 *   Species       the permanent encyclopedia, a water at a time, with each water's mastery
 *   Trophy Room   the favourite catches (ui/trophyRoom.ts)
 *   Special Fish  the special fish, what they unlock and the passive bonus (ui/trophies.ts)
 *   Achievements  the collector's totals and every reward that can be claimed
 *
 * One section is on screen at a time, and the waters of the encyclopedia fold, so the tab stays short on a phone.
 * Other parts of the page open a section through `openCollection` (the `fishing:open-tab` event, play/app.ts).
 */
import { LOCATIONS, SPECIES, special } from '../../game/content';
import { TIERS, allMastery, masterySummary, percent, type LocationMastery, type SpeciesMastery, type TierId } from '../../game/mastery';
import { achievements, collectorStats, isUnlocked, locationProgress, unlockText } from '../../game/progress';
import type { Save } from '../../game/types';
import { friendlyError } from '../../errors';
import { RARITY_CLASS } from '../../i18n';
import { fmtWeight, h, icon, mount, segBar, sigOf } from '../../ui/dom';
import { panelSkeleton, whilePlayerLoads } from './skeleton';
import { toast } from '../../ui/toast';
import { fishArt } from '../fishSprite';
import { claim, claimsSig, claiming } from '../claims';
import { getSave, rev } from '../state';
import { pearl, rarityTag } from './fmt';
import { masteryBadge } from './masteryBadge';
import { renderSpecials, specialsSig } from './trophies';
import { trophiesOf } from '../../game/favorites';
import { renderRoom, roomSig } from './trophyRoom';

export type CollectionView = 'species' | 'room' | 'special' | 'achievements';
const VIEWS: [CollectionView, string][] = [
  ['species', 'Species'],
  ['room', 'Trophy Room'],
  ['special', 'Special Fish'],
  ['achievements', 'Achievements'],
];
let view: CollectionView = 'species';
/** The waters whose species are unfolded. Empty until the first draw, which opens the water the player fishes. */
let openWaters: Set<number> | null = null;
let redraw: () => void = () => {};

export function initCollection(host: HTMLElement): () => void {
  redraw = mount(
    host,
    () => sigOf(rev(), claimsSig(), view, openWaters && [...openWaters], roomSig(), specialsSig()),
    render,
    whilePlayerLoads(() => panelSkeleton('Loading your collection', { line: 'Discovered 00/00 species', boxes: 4, height: 88 })),
  );
  return redraw;
}

/** Shows one section of the Collection. The caller brings the tab itself into view (play/app.ts). */
export function openCollection(v: CollectionView): void {
  view = v;
  redraw();
}

/**
 * The button of a reward that is ready. While its claim is on its way (play/claims.ts) it waits: disabled, with the
 * turning square, and it comes back like that from every redraw until the transaction is settled.
 */
export function claimButton(id: string, reward: number): HTMLElement {
  const busy = claiming(id);
  return h('button', {
    class: `btn btn-primary btn-sm${busy ? ' busy' : ''}`,
    text: busy ? 'Claiming…' : `Claim ${pearl(reward)} PEARL`,
    title: busy ? 'Waiting for the transaction' : undefined,
    disabled: busy,
    attrs: busy ? { type: 'button', 'aria-busy': 'true' } : { type: 'button' },
    onclick: () => {
      // a refused or failed transaction has already been reported (play/chain.ts); this is for anything else
      claim(id).then(
        (got) => got !== undefined && toast(`+${pearl(got)} PEARL`, 'ok'),
        (e) => {
          console.warn('claim failed', e);
          toast(`Claim reward: ${friendlyError(e)}`, 'err');
        },
      );
    },
  });
}

/** What a species still owes the tier its water is working on, as the line under its card. */
function requirement(m: SpeciesMastery | undefined, tier: TierId | null): HTMLElement | null {
  if (!m) return h('span', { class: 'item-req muted', text: 'bonus: not part of mastery' });
  if (tier === null) return h('span', { class: 'item-req done', text: 'mastered' });
  if (tier === 'explorer') return h('span', { class: `item-req${m.explorer.done ? ' done' : ''}`, text: m.explorer.done ? 'discovered' : 'to discover' });
  if (tier === 'angler') return h('span', { class: `item-req${m.angler.done ? ' done' : ''}`, text: `${m.angler.have}/${m.angler.need} landed` });
  if (!m.master) return h('span', { class: 'item-req done', text: 'no trophy asked' });
  return h('span', { class: `item-req${m.master.done ? ' done' : ''}`, text: m.master.done ? `trophy ${fmtWeight(m.master.need)}+` : `trophy from ${fmtWeight(m.master.need)}` });
}

/** All three requirements of a species, for the card's tooltip. */
function requirementsTitle(m: SpeciesMastery): string {
  const mark = (done: boolean): string => (done ? 'done' : 'to do');
  return [
    `Explorer: discover it (${mark(m.explorer.done)})`,
    `Experienced Angler: land ${m.angler.need} (${m.angler.have}/${m.angler.need})`,
    m.master ? `Master: a personal best of ${fmtWeight(m.master.need)} or more (${mark(m.master.done)})` : 'Master: no trophy asked of a fish this rare',
  ].join('\n');
}

function speciesCard(s: Save, id: number, isSpecial: boolean, mastery: LocationMastery): HTMLElement {
  const sp = SPECIES[id];
  const e = s.dex[id];
  const m = mastery.species.find((x) => x.speciesId === id);
  const req = requirement(m, mastery.current);
  if (!e) {
    return h(
      'div',
      { class: `item dex unknown ${RARITY_CLASS[sp.rarity]}`, title: isSpecial ? 'A special fish. Extremely rare.' : sp.hidden ? 'A hidden species. Very rare.' : `Not discovered yet${m ? `\n${requirementsTitle(m)}` : ''}` },
      fishArt(id, { silhouette: true }),
      h('span', { class: 'item-name', text: '???' }),
      h('span', { class: 'item-tags' }, rarityTag(sp.rarity)),
      h('span', { class: 'item-meta muted', text: isSpecial ? 'special' : sp.hidden ? 'hidden' : 'undiscovered' }),
      req,
    );
  }
  return h(
    'div',
    { class: `item dex ${RARITY_CLASS[sp.rarity]}`, title: `${fmtWeight(sp.minWeight)} – ${fmtWeight(sp.maxWeight)} · base price ${pearl(sp.basePrice)} PEARL${m ? `\n${requirementsTitle(m)}` : ''}` },
    fishArt(id),
    h('span', { class: 'item-name', text: sp.name }),
    h('span', { class: 'item-tags' }, rarityTag(sp.rarity)),
    h('span', { class: 'item-meta' }, h('span', { text: `×${e.count}` }), h('span', { text: `best ${fmtWeight(e.best)}` })),
    req,
  );
}

const sectionId = (locationId: number): string => `dex-loc-${locationId}`;

/** All eight waters at a glance: a badge each, and the rank they add up to. */
function masteryOverview(all: LocationMastery[]): HTMLElement {
  const sum = masterySummary(all);
  return h(
    'section',
    { class: 'mastery-sum' },
    h(
      'div',
      { class: 'mastery-sum-head' },
      h('h3', { text: 'Water mastery' }),
      h('span', { class: `badge${sum.tiers ? ' badge-on' : ''}`, text: sum.title }),
      h('div', { class: 'spacer' }),
      h('span', {
        class: 'muted small',
        text: `${sum.tiers}/${sum.tiersTotal} tiers`,
        title: `Explorer in ${sum.explorer}, Experienced Angler in ${sum.angler}, Master in ${sum.master} of ${sum.locations} waters.\nEvery fish you have ever landed counts, the sold ones too. A badge only: no XP, PEARL or energy.`,
      }),
    ),
    h(
      'div',
      { class: 'mastery-row' },
      all.map((m) => {
        const loc = LOCATIONS[m.locationId];
        // a water with fish landed but no tier yet is on its way, not "not started"
        const started = m.level === 0 && m.progress > 0;
        const tier = m.level > 0 ? TIERS[m.level - 1].name : started ? null : 'not started';
        const next = m.current ? `${percent(m.progress, false)}% of ${TIERS[m.level].name}` : null;
        return h(
          'button',
          {
            class: `mastery-chip lvl-${m.level}${started ? ' started' : ''}`,
            title: `${loc.name}: ${[tier, next].filter(Boolean).join(' · ')}`,
            attrs: { type: 'button' },
            onclick: () => {
              openWaters?.add(loc.id);
              redraw();
              document.getElementById(sectionId(loc.id))?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
            },
          },
          masteryBadge(loc.id, m.level, 2, started),
          h('span', { class: 'mastery-chip-name', text: loc.name }),
        );
      }),
    ),
  );
}

/** One water's mastery: its badge, the tier being worked on with a bar, and the three tiers as a row of steps. */
function masteryBlock(m: LocationMastery): HTMLElement {
  const now = m.current ? TIERS[m.level] : null;
  const pct = percent(m.progress, m.current === null);
  return h(
    'div',
    { class: `mastery lvl-${m.level}` },
    masteryBadge(m.locationId, m.level, 3, m.level === 0 && m.progress > 0),
    h(
      'div',
      { class: 'mastery-body' },
      h(
        'div',
        { class: 'mastery-line' },
        h('b', { text: m.level > 0 ? TIERS[m.level - 1].name : 'No mastery yet' }),
        h('span', { class: 'muted small', text: now ? `next: ${now.name}` : 'every tier complete' }),
        h('div', { class: 'spacer' }),
        h('span', { class: 'mastery-pct', text: `${pct}%` }),
      ),
      segBar(pct, 100, 20, 'mastery-bar'),
      h(
        'ol',
        { class: 'mastery-tiers' },
        m.tiers.map((t, i) =>
          h(
            'li',
            { class: t.done ? 'done' : i === m.level ? 'now' : '', title: TIERS[i].rule },
            h('span', { class: 'mastery-step', text: t.done ? '✓' : String(i + 1) }),
            h('span', { text: t.name }),
            t.done ? null : h('span', { class: 'muted', text: `${percent(t.progress, false)}%` }),
          ),
        ),
      ),
      now ? h('p', { class: 'muted small', text: `${now.name}: ${now.rule.charAt(0).toLowerCase()}${now.rule.slice(1)}.` }) : null,
    ),
  );
}

/** The encyclopedia: every water folds, and the one the player fishes starts unfolded. */
function species(s: Save): HTMLElement[] {
  const st = collectorStats(s);
  const ach = achievements(s);
  const mastery = allMastery(s.dex);
  const waters = (openWaters ??= new Set([s.location]));
  const allOpen = waters.size === LOCATIONS.length;
  const out: HTMLElement[] = [
    h(
      'div',
      { class: 'toolbar' },
      h('span', { class: 'muted', text: `Discovered ${st.discovered}/${st.total} species` }),
      h('span', { class: 'badge', text: st.title }),
      h('div', { class: 'spacer' }),
      h('button', {
        class: 'btn btn-sm btn-ghost',
        text: allOpen ? 'Fold all waters' : 'Unfold all waters',
        attrs: { type: 'button' },
        onclick: () => {
          openWaters = new Set(allOpen ? [] : LOCATIONS.map((l) => l.id));
          redraw();
        },
      }),
    ),
    h('p', { class: 'muted small', text: 'A species stays discovered even after you sell every specimen.' }),
    masteryOverview(mastery),
  ];
  for (const loc of LOCATIONS) {
    const unlocked = isUnlocked(s, loc);
    const open = waters.has(loc.id);
    const p = locationProgress(s, loc);
    const a = ach.find((x) => x.id === `loc:${loc.id}`);
    const sp = loc.special ? special(loc.special) : undefined;
    const m = mastery[loc.id];
    const bodyId = `${sectionId(loc.id)}-body`;
    out.push(
      h(
        'section',
        { class: `dex-sec${unlocked ? '' : ' locked'}${open ? ' open' : ''}`, attrs: { id: sectionId(loc.id) } },
        h(
          'div',
          { class: 'dex-head' },
          // the heading is the fold's own button; the claim button sits beside it, never inside
          h(
            'h3',
            null,
            h(
              'button',
              {
                class: 'dex-fold',
                attrs: { type: 'button', 'aria-expanded': String(open), 'aria-controls': bodyId },
                onclick: () => {
                  if (!waters.delete(loc.id)) waters.add(loc.id);
                  redraw();
                },
              },
              h('span', { class: 'dd-caret', attrs: { 'aria-hidden': 'true' } }),
              unlocked ? null : icon('lock', 'Locked'),
              h('span', { text: loc.name }),
              h('span', { class: 'dex-count', text: `${p.have}/${p.of}` }),
              h('span', { class: `dex-tier lvl-${m.level}`, text: m.level > 0 ? TIERS[m.level - 1].name : '' }),
            ),
          ),
          h('div', { class: 'spacer' }),
          a && a.done && !a.claimed ? claimButton(a.id, a.reward) : h('span', { class: 'muted small', text: a?.claimed ? 'collection reward claimed' : `complete for ${pearl(a?.reward ?? 0)} PEARL` }),
        ),
        open
          ? h(
              'div',
              { class: 'dex-body', attrs: { id: bodyId } },
              unlocked ? null : h('p', { class: 'warn small', text: unlockText(loc.unlock, s) }),
              masteryBlock(m),
              h('div', { class: 'grid dex-grid' }, loc.pool.map(([id]) => speciesCard(s, id, false, m)), sp ? speciesCard(s, sp.speciesId, true, m) : null),
            )
          : null,
      ),
    );
  }
  return out;
}

/** The collector's totals, and every achievement with what it pays. */
function collector(s: Save): HTMLElement[] {
  const st = collectorStats(s);
  const tile = (k: string, v: string): HTMLElement => h('div', { class: 'tk-big' }, h('span', { class: 'k', text: k }), h('span', { class: 'v', text: v }));
  return [
    h(
      'section',
      { class: 'shop-sec' },
      h('div', { class: 'dex-head' }, h('h3', { text: 'Master Collector' }), h('div', { class: 'spacer' }), h('span', { class: 'badge', text: st.title })),
      h(
        'div',
        { class: 'tk-lo-out' },
        tile('Species', `${st.discovered}/${st.total}`),
        tile('Legendary+', `${st.legendary}/${st.legendaryTotal}`),
        tile('Locations done', `${st.locationsComplete}/${st.locations}`),
        tile('Fish landed', String(s.stats.catches)),
      ),
    ),
    h(
      'section',
      { class: 'shop-sec' },
      h('h3', { text: 'Achievements' }),
      achievements(s).map((a) =>
        h(
          'div',
          { class: `shop-row${a.claimed ? ' done' : ''}` },
          h('div', { class: 'shop-desc' }, h('b', { text: a.title }), h('span', { class: 'muted small', text: `${a.desc} · ${a.have}/${a.goal}` })),
          h('div', { class: 'shop-act' }, a.claimed ? h('span', { class: 'ok small', text: 'claimed' }) : a.done ? claimButton(a.id, a.reward) : h('span', { class: 'pearl', text: `${pearl(a.reward)} PEARL` })),
        ),
      ),
    ),
  ];
}

function render(): HTMLElement[] {
  const s = getSave();
  const st = collectorStats(s);
  const trophies = trophiesOf(s).length;
  const toClaim = achievements(s).filter((a) => a.done && !a.claimed).length;
  /** What a section holds, beside its name: read without opening it. */
  const count: Record<CollectionView, string> = {
    species: `${st.discovered}/${st.total}`,
    room: trophies ? String(trophies) : '',
    special: s.specialsFound.length ? String(s.specialsFound.length) : '',
    achievements: toClaim ? `${toClaim} to claim` : '',
  };
  const nav = h(
    'div',
    { class: 'chips dex-nav', attrs: { role: 'tablist', 'aria-label': 'Collection sections' } },
    VIEWS.map(([k, label]) =>
      h(
        'button',
        { class: `chip${view === k ? ' active' : ''}${k === 'achievements' && toClaim ? ' chip-ready' : ''}`, attrs: { type: 'button', role: 'tab', 'aria-selected': String(view === k) }, onclick: () => openCollection(k) },
        label,
        count[k] ? h('span', { class: 'chip-n', text: count[k] }) : null,
      ),
    ),
  );
  const body = view === 'species' ? species(s) : view === 'room' ? renderRoom(redraw) : view === 'special' ? renderSpecials(redraw) : collector(s);
  return [nav, h('div', { class: `dex-view dex-view-${view}`, attrs: { role: 'tabpanel' } }, body)];
}
