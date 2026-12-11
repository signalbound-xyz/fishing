/**
 * Season Hunt is the game's one competition in the navigation; the tournaments are retired from it, not removed.
 * These read the sources, because the pages need a browser to run: what they guard is that nobody deletes the way
 * to an old tournament prize while tidying the menu.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NAV, NavMemory, TITLES, guardRoute, parseRoute, type Page } from './routes';

const src = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('tournaments, retired', () => {
  const header = src('./ui/header.ts');
  const app = src('./app.ts');
  const cupPage = src('./ui/cup.ts');
  const cup = src('./cup.ts');
  const hunt = src('./ui/hunt.ts');

  it('the top navigation has the Season Hunt and no Tournaments', () => {
    // the header draws its links from the route table and from nothing else
    expect(header).toContain("h('nav', { class: 'topnav', attrs: { 'aria-label': 'Pages' } }, links)");
    expect(header).toContain('NAV.map(');
    expect(NAV.find((n) => n.id === 'hunt')).toMatchObject({ label: 'Hunt', name: 'Season Hunt', href: '#/hunt' });
    expect(NAV.some((n) => n.href === '#/cup' || /tournament/i.test(n.label))).toBe(false);
  });

  it('the tournaments page is still there, at the same address', () => {
    expect(parseRoute('#/cup')).toMatchObject({ page: 'cup', nav: null });
    expect(app).toContain("show(cupEl, page === 'cup')");
    expect(app).toContain('initCup(cupEl)');
    expect(cupPage).toContain('Legacy tournaments');
  });

  it('the Season Hunt page links to it', () => {
    expect(hunt).toContain("textLink({ href: '#/cup', text: 'Legacy tournaments →' })");
  });

  it('a prize won in a tournament can still be claimed, and an unwon one taken back', () => {
    expect(cup).toMatch(/functionName: 'enter' \| 'cast' \| 'reel' \| 'claim' \| 'reclaim'/);
    expect(cupPage).toContain('cupOps.claim(c.id)');
    expect(cupPage).toContain('cupOps.reclaim(c.id)');
  });

  it('the client announces no tournament: it has no call that creates one', () => {
    for (const text of [cup, cupPage]) expect(text).not.toMatch(/functionName: 'create'/);
  });
});

/** The public Trophy Room is a page for visitors: these guard what it may and may not do. */
describe('an angler’s public Trophy Room', () => {
  const app = src('./app.ts');
  const angler = src('./ui/angler.ts');
  const room = src('./ui/trophyRoom.ts');
  const hunt = src('./ui/hunt.ts');
  const ranks = src('./ui/ranks.ts');

  it('opens without a sign-in, while the rest of the game stays behind it', () => {
    const visitor = { gated: true, player: false, wanted: null, signingOut: false };
    const room = `#/angler/${'0x'.padEnd(42, 'a')}`;
    expect(guardRoute({ ...visitor, page: parseRoute(room).page, hash: room })).toEqual({ to: null, wanted: null });
    for (const hash of ['#/', '#/hunt', '#/tackle', '#/ranks', '#/room', '#/profile', '#/cup', '#/stats', '#/nowhere']) {
      expect(guardRoute({ ...visitor, page: parseRoute(hash).page, hash })).toEqual({ to: '', wanted: hash });
    }
    expect(app).toContain('guardRoute({ page: at.page, hash: location.hash, gated: !!GATED');
    expect(app).toContain('initAngler(anglerEl, visiting)');
  });

  it('has no control that changes a room', () => {
    for (const forbidden of ['toggleFavorite', 'setPublished', 'setDesign', 'roomSync', 'onRemove', 'copyRoomLink', 'ops.']) expect(angler).not.toContain(forbidden);
    // the same wall the owner sees, asked for without the remove button
    expect(angler).toMatch(/gallery\(\{ all, design: room\.design, ui, rerender: redraw, label: 'Trophies', empty: [^}]+, cls: 'ang-room' \}\)/);
    expect(room).toContain("page.items.map((t) => frame(t, onRemove ? () => onRemove(t) : undefined, true))");
  });

  it('is the same wall for its owner and for a visitor', () => {
    expect(room).toContain("gallery({ all, design: myDesign(s), ui, rerender, label: 'My Trophy Room', empty: emptyRoom(), onRemove: remove, cls: 'room-wall' })");
    expect(angler).not.toContain("class: 'room-grid'");
  });

  it('leads its owner to the room’s own page to change it', () => {
    expect(angler).toContain("const MY_ROOM = '#/room';");
    expect(angler).toContain("text: 'Manage my room'");
    expect(angler).toContain("linkButton({ href: MY_ROOM, text: 'Open My Trophy Room'");
    expect(angler).not.toContain('fishing:open-tab');
  });

  it('never lets an older read of a room overwrite a newer one, and marks a room it could not refresh', () => {
    expect(angler).toContain('if (loaded.for !== address || reads !== room || !room.fresh(ticket)) return;');
    expect(angler).toContain('room.accept(ticket);');
    // another angler's room starts its own count of reads
    expect(angler).toContain('reads = latest();');
    expect(angler).toContain("badge('Not up to date'");
  });

  it('other parts of the page can still ask for a tab', () => {
    expect(app).toContain("window.addEventListener('fishing:open-tab'");
    expect(app).toContain("trophy: '#/room'");
  });

  it('the Season Hunt winner leads to their room and keeps the explorer as its own link', () => {
    expect(hunt).toContain("row('Angler', accountLink(w.player)");
    expect(hunt).toContain('accountExplorerLink(w.player)');
    expect(ranks).toContain('accountLink(r.address, name)');
  });
});

// ------------------------------------------------------------------ the routes themselves

describe('the pages of the game', () => {
  it('has five destinations, in their order', () => {
    expect(NAV.map((n) => [n.id, n.label, n.href])).toEqual([
      ['pond', 'Pond', '#/'],
      ['hunt', 'Hunt', '#/hunt'],
      ['tackle', 'Tackle', '#/tackle'],
      ['ranks', 'Ranks', '#/ranks'],
      ['room', 'My Room', '#/room'],
    ]);
    // the navigation says "Hunt"; the destination keeps its full name, on its page and for a screen reader
    expect(NAV.find((n) => n.id === 'hunt')?.name).toBe('Season Hunt');
    expect(TITLES.hunt).toBe('Season Hunt · Onchain Fishing');
  });

  it('opens each page at its address, and lights its item of the navigation', () => {
    const cases: [string, Page, string | null][] = [
      ['', 'landing', null],
      ['#', 'landing', null],
      ['#/', 'pond', 'pond'],
      ['#/hunt', 'hunt', 'hunt'],
      ['#/tackle', 'tackle', 'tackle'],
      ['#/ranks', 'ranks', 'ranks'],
      ['#/room', 'room', 'room'],
      ['#/profile', 'stats', 'room'],
      ['#/cup', 'cup', null],
      ['#/stats', 'debug', null],
    ];
    for (const [hash, page, nav] of cases) expect(parseRoute(hash), hash).toMatchObject({ page, nav });
  });

  it('keeps My Room lit on both of its pages', () => {
    expect(parseRoute('#/room').nav).toBe('room');
    expect(parseRoute('#/profile').nav).toBe('room');
  });

  it('every destination of the navigation is a page, and no two share an address', () => {
    for (const n of NAV) expect(parseRoute(n.href)).toMatchObject({ nav: n.id, hash: n.href });
    expect(new Set(NAV.map((n) => n.href)).size).toBe(NAV.length);
  });

  it('opens a public Trophy Room at the address it always had', () => {
    const hash = '#/angler/0x92b7000000000000000000000000000000b8c7';
    expect(parseRoute(hash)).toEqual({ page: 'angler', nav: null, hash });
    // whatever follows the prefix is the room page's to judge (it says when it is not an address)
    expect(parseRoute('#/angler/nobody').page).toBe('angler');
  });

  it('forgives a trailing slash and a query, and says how the address is written', () => {
    expect(parseRoute('#/ranks/')).toMatchObject({ page: 'ranks', hash: '#/ranks' });
    expect(parseRoute('#/room?from=share')).toMatchObject({ page: 'room', hash: '#/room' });
    expect(parseRoute('#/profile/?x=1')).toMatchObject({ page: 'stats', hash: '#/profile' });
    expect(parseRoute('#/').hash).toBe('#/');
  });

  it('never shows another page for an address that names none', () => {
    for (const hash of ['#/nowhere', '#/rooms', '#/room/extra', '#/Ranks', '#ranks', '#/trophy', '#/constructor', '#/__proto__']) expect(parseRoute(hash), hash).toMatchObject({ page: 'unknown', nav: null });
  });

  it('has a title for every page', () => {
    expect(TITLES.ranks).toBe('Leaderboard · Onchain Fishing');
    expect(TITLES.room).toBe('My Trophy Room · Onchain Fishing');
    expect(TITLES.stats).toBe('My Stats · Onchain Fishing');
    expect(TITLES.unknown).toMatch(/not found/i);
  });
});

describe('who may open a page', () => {
  const base = { gated: true, wanted: null, signingOut: false };

  it('lets a signed-in player open every page of the game', () => {
    for (const hash of ['#/', '#/hunt', '#/tackle', '#/ranks', '#/room', '#/profile', '#/cup', '#/stats']) {
      expect(guardRoute({ ...base, player: true, page: parseRoute(hash).page, hash })).toEqual({ to: null, wanted: null });
    }
  });

  it('remembers the page a visitor asked for and opens it once they are in', () => {
    // a link to the leaderboard, opened signed out: the landing, with the page kept
    const asked = guardRoute({ ...base, player: false, page: 'ranks', hash: '#/ranks' });
    expect(asked).toEqual({ to: '', wanted: '#/ranks' });
    // the sign-in comes back while the landing is open
    expect(guardRoute({ ...base, player: true, page: 'landing', hash: '', wanted: asked.wanted })).toEqual({ to: '#/ranks', wanted: null });
  });

  it('opens the pond for a player who arrives with no page asked for', () => {
    expect(guardRoute({ ...base, player: true, page: 'landing', hash: '' })).toEqual({ to: '#/', wanted: null });
  });

  it('a session being restored on reload stays on its page', () => {
    // "player" is true while the sign-in of a browser that was signed in is on its way back (ui/header.ts)
    expect(guardRoute({ ...base, player: true, page: 'room', hash: '#/room' })).toEqual({ to: null, wanted: null });
    expect(guardRoute({ ...base, player: true, page: 'stats', hash: '#/profile' })).toEqual({ to: null, wanted: null });
  });

  it('after a sign-out the next sign-in starts at the pond, not where the last player was', () => {
    expect(guardRoute({ ...base, player: false, page: 'room', hash: '#/room', signingOut: true })).toEqual({ to: '', wanted: null });
  });

  it('leaves a visitor on the landing', () => {
    expect(guardRoute({ ...base, player: false, page: 'landing', hash: '' })).toEqual({ to: null, wanted: null });
  });

  it('closes nothing where there is no sign-in to ask for', () => {
    for (const hash of ['#/', '#/ranks', '#/room', '#/profile']) expect(guardRoute({ ...base, gated: false, player: false, page: parseRoute(hash).page, hash }).to).toBeNull();
  });
});

describe('where a page was left', () => {
  it('opens a new page at its top and numbers it', () => {
    const m = new NavMemory();
    expect(m.enter(null, 0)).toEqual({ seq: 1, fresh: true, scroll: 0 });
    expect(m.enter(null, 640)).toEqual({ seq: 2, fresh: true, scroll: 0 });
  });

  it('returns to the row of the leaderboard a room was opened from', () => {
    const m = new NavMemory();
    const ranks = m.enter(null, 0);
    // scrolled down the table, then into an angler's room
    const room = m.enter(null, 1200);
    expect(room.scroll).toBe(0);
    // Back: the leaderboard, where it was left
    expect(m.enter({ nav: ranks.seq }, 300)).toEqual({ seq: ranks.seq, fresh: false, scroll: 1200 });
    // Forward: the room, where it was left
    expect(m.enter({ nav: room.seq }, 1200)).toEqual({ seq: room.seq, fresh: false, scroll: 300 });
  });

  it('counts on from an entry that outlived a reload', () => {
    const m = new NavMemory();
    // the page was reloaded on an entry numbered before: nothing is remembered about it
    expect(m.enter({ nav: 7 }, 0)).toEqual({ seq: 7, fresh: false, scroll: 0 });
    expect(m.enter(null, 90).seq).toBe(8);
    expect(m.enter({ nav: 7 }, 0).scroll).toBe(90);
  });

  it('takes a state it did not write for a new page', () => {
    const m = new NavMemory();
    for (const state of [undefined, 'x', {}, { nav: 0 }, { nav: -2 }, { nav: 1.5 }, { nav: '3' }]) expect(m.enter(state, 0).fresh).toBe(true);
  });
});

/** These read the sources, because the pages need a browser to run: they guard the wiring of the new pages. */
describe('the wiring of the navigation', () => {
  const app = src('./app.ts');
  const header = src('./ui/header.ts');
  const collection = src('./ui/collection.ts');
  const keepnet = src('./ui/keepnet.ts');
  const pond = src('./ui/pond.ts');
  const profile = src('./ui/profile.ts');
  const ranks = src('./ui/ranks.ts');
  const myRoom = src('./ui/myRoom.ts');
  const room = src('./ui/trophyRoom.ts');
  const chain = src('./chain.ts');
  const board = src('./board.ts');

  it('every page has its element, and exactly the open one is shown', () => {
    for (const line of ["show(pondEl, page === 'pond')", "show(huntEl, page === 'hunt')", "show(tackleEl, page === 'tackle')", "show(ranksEl, page === 'ranks')", "show(roomEl, page === 'room')", "show(profileEl, page === 'stats')", "show(anglerEl, page === 'angler')", "show(statsEl, page === 'debug')", "show(lostEl, page === 'unknown')"]) {
      expect(app).toContain(line);
    }
    expect(app).toContain('initRanks(ranksEl)');
    expect(app).toContain('initMyRoom(roomEl)');
    expect(app).toContain('initProfile(profileEl)');
  });

  it('back and forward go through the same route, and return to where the page was', () => {
    expect(app).toContain("window.addEventListener('hashchange', () => {\n  const leftAt = window.scrollY;\n  route();\n  arrive(leftAt);\n});");
    expect(app).toContain("if (at.fresh) history.replaceState({ nav: at.seq }, '');");
    // the page is scrolled by the game alone, and only once the page it returned to has been drawn
    expect(app).toContain("history.scrollRestoration = 'manual'");
    expect(app).toContain('if (scroll) queueMicrotask(() => window.scrollTo(0, at.scroll));');
  });

  it('the header lights the navigation from the route, My Room on both of its pages', () => {
    expect(header).toContain('const lit = parseRoute(location.hash).nav;');
    expect(header).toContain("'aria-current': 'page'");
  });

  it('the pond keeps three tabs, and the Collection three sections without the Trophy Room', () => {
    expect(app).toMatch(/const TABS: \[Tab, string\]\[\] = \[\n {2}\['inv', 'Keepnet'\],\n {2}\['daily', 'Daily'\],\n {2}\['dex', 'Collection'\],\n\];/);
    expect(collection).toMatch(/const VIEWS: \[CollectionView, string\]\[\] = \[\n {2}\['species', 'Species'\],\n {2}\['special', 'Special Fish'\],\n {2}\['achievements', 'Achievements'\],\n\];/);
    expect(collection).toContain("export type CollectionView = 'species' | 'special' | 'achievements';");
    expect(collection).not.toContain('renderRoom');
  });

  it('an old request for the Trophy Room section or the Ranks tab opens the new page', () => {
    expect(app).toContain("const MOVED: Record<string, string> = { trophy: '#/room', room: '#/room', ranks: '#/ranks', leaderboard: '#/ranks', stats: '#/profile', profile: '#/profile' };");
    expect(app).toContain('location.hash = MOVED[want];');
    // and what is still a section of the Collection is still opened there
    expect(app).toContain("const SECTIONS: Record<string, CollectionView> = { dex: 'species', species: 'species', special: 'special', achievements: 'achievements' };");
  });

  it('the keepnet, the catch card and My Stats lead straight to the room', () => {
    expect(keepnet).toContain("textLink({ href: '#/room', text: savedCount ?");
    expect(keepnet).toMatch(/My Trophy Room · \$\{savedCount\} \$\{savedCount === 1 \? 'trophy' : 'trophies'\} →/);
    expect(keepnet).not.toContain('showRoom');
    expect(pond).toContain("textLink({ href: '#/room', text: 'Open my Trophy Room →' })");
    expect(profile).toContain("textLink({ href: '#/room', text: 'My Trophy Room →', inline: true, id: 'pf-link-room' })");
    expect(room).toContain("location.hash = '#/room';");
  });

  it('My Room has two pages under one header', () => {
    expect(myRoom).toContain("{ id: 'room', label: 'Trophy Room', href: '#/room'");
    expect(myRoom).toContain("{ id: 'stats', label: 'My Stats', href: '#/profile' }");
    expect(myRoom).toContain("...personalHead('room', () => redraw())");
    expect(profile).toContain("const head = personalHead('stats', () => redraw());");
  });

  it('the leaderboard is a page of its own and My Stats does not repeat it', () => {
    expect(profile).not.toContain('accountLink');
    expect(profile).not.toContain("from '../board'");
    expect(src('./ui/weekLog.ts')).not.toContain("from '../board'");
    expect(ranks).toContain("from '../board'");
    // every row leads to its angler's room, without reading anything for it
    expect(ranks).toContain('roomHash(r.address)');
    expect(ranks).not.toContain('readPublicRoom');
    // and no prize is named there
    expect(ranks).not.toMatch(/BLEND|PEARL prize|reward/i);
  });

  it('the week’s table is read whole, and only while its page is open', () => {
    expect(chain).not.toContain('0n, 200n');
    expect(chain).toContain("functionName: 'weekStandings', args: [id, BigInt(offset), BigInt(limit)]");
    expect(chain).toContain("functionName: 'weekPlayerCount'");
    expect(board).toContain('readStandings(weekSource(week)');
    expect(board).toContain('if (LOCAL_GAME || !wanted) return;');
    expect(board).toContain('const alive = (): boolean => mine === reading && wanted && weekId(Date.now()) === week;');
    expect(app).toContain("wantBoard(page === 'ranks');");
  });

  it('a place is told only from a table that was read to its end', () => {
    expect(ranks).toContain("complete = board.status === 'ready' && board.complete;");
    expect(ranks).toContain("h('td', { class: 'rk-rank', text: places ? String(r.rank) : '·' })");
    expect(ranks).toContain("text: 'Try again'");
    expect(ranks).toContain("'Not ranked yet'");
  });

  it('the history by water is read only while its section of My Stats is open', () => {
    expect(profile).toContain("const syncWants = (): void => wantCareer(pageOpen && openSections.has('waters'));");
    expect(profile).toContain('const openSections = new Set<SectionId>();');
    expect(app).toContain("wantProfile(page === 'stats');");
  });

  it('a redraw of My Stats keeps the search field and the keyboard', () => {
    expect(profile).toContain('return (redraw = keepFocus(host, draw));');
    expect(profile).toContain("id: 'pf-species-search'");
    expect(profile).toContain('value: speciesQuery');
  });

  it('My Stats shows no zeros for a state the chain has not answered for', () => {
    expect(profile).toContain('if (!playerVerified()) {');
    expect(profile).toContain("text: 'Your stats could not be read from the chain.'");
  });
});
