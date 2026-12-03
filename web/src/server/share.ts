/**
 * The share page of a Trophy Room: `/angler/0x…` (web/api/share.js behind a rewrite, see vercel.json).
 *
 * The game is one page with its rooms behind `#/angler/0x…`, and a crawler that makes a link preview never runs
 * the page: it reads the HTML it is given and stops. So a shared room needs an address that answers with the
 * preview already in it. This is that address: a few lines of HTML with the Open Graph tags and a picture, which
 * sends a person's browser on to the room itself at once.
 *
 * Only what is public is told here: a room that is not published (or does not exist, or cannot be read just now)
 * gets the game's own title and picture, and nothing about its owner. The room is read from the chain when the
 * page is asked for (roomRead.ts); this function keeps nothing and needs no configuration.
 */
import { SPECIES } from '../game/content';
import { designOf, parseAddress, type PublicRoom } from '../game/room';
import { RARITY_NAMES } from '../i18n';
import { shareImage, type ShareCard } from './shareImage';

const short = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The fish that stand for a room: the rarest first, then the heaviest. */
function best(room: PublicRoom): number[] {
  return [...room.fish].sort((a, b) => (SPECIES[b.speciesId]?.rarity ?? 0) - (SPECIES[a.speciesId]?.rarity ?? 0) || b.weight - a.weight).map((f) => f.speciesId);
}

export function cardOf(room: PublicRoom): ShareCard {
  return { owner: short(room.address), design: room.design, fish: best(room), trophies: room.fish.length, species: new Set(room.fish.map((f) => f.speciesId)).size };
}

const GAME_CARD: ShareCard = { design: 'wood', fish: [], trophies: 0, species: 0 };

export function describe(room: PublicRoom | null): { title: string; description: string } {
  if (!room) return { title: 'Trophy Room · Onchain Fishing', description: 'An onchain pixel fishing game: cast the line, fight the fish, keep the catch.' };
  const card = cardOf(room);
  const top = SPECIES[card.fish[0]];
  const parts = [`${card.trophies} ${card.trophies === 1 ? 'trophy' : 'trophies'}`, `${card.species} species`];
  if (top) parts.push(`rarest: ${top.name} (${RARITY_NAMES[top.rarity]})`);
  parts.push(designOf(room.design).name);
  return { title: `${short(room.address)}'s Trophy Room · Onchain Fishing`, description: parts.join(' · ') };
}

export function sharePage(origin: string, address: string | null, room: PublicRoom | null): string {
  const { title, description } = describe(room);
  const target = address ? `${origin}/#/angler/${address}` : `${origin}/`;
  const url = address ? `${origin}/angler/${address}` : `${origin}/`;
  // the picture's address changes with the room, so a network that keeps pictures fetches the new one
  const image = `${origin}/api/share?image=1${room ? `&address=${room.address}&v=${room.updatedAt}-${room.fish.length}` : ''}`;
  const meta = (attr: 'name' | 'property', key: string, value: string): string => `<meta ${attr}="${key}" content="${esc(value)}">`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${meta('name', 'description', description)}
${meta('property', 'og:type', 'website')}
${meta('property', 'og:site_name', 'Onchain Fishing')}
${meta('property', 'og:title', title)}
${meta('property', 'og:description', description)}
${meta('property', 'og:url', url)}
${meta('property', 'og:image', image)}
${meta('property', 'og:image:width', '1200')}
${meta('property', 'og:image:height', '630')}
${meta('name', 'twitter:card', 'summary_large_image')}
${meta('name', 'twitter:title', title)}
${meta('name', 'twitter:description', description)}
${meta('name', 'twitter:image', image)}
<link rel="canonical" href="${esc(url)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
</head>
<body>
<p><a href="${esc(target)}">Open the Trophy Room in Onchain Fishing</a></p>
<script>location.replace(${JSON.stringify(target)})</script>
</body>
</html>
`;
}

/**
 * `read` is the chain's word on a room: the public room, null for one that is not published, a throw when the
 * chain cannot be asked. A host without the Trophy Rooms contract passes null.
 */
export function createShareHandler(read: ((address: `0x${string}`) => Promise<PublicRoom | null>) | null): (request: Request) => Promise<Response> {
  return async (request) => {
    const url = new URL(request.url);
    const origin = `${request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${request.headers.get('x-forwarded-host') ?? url.host}`;
    const address = parseAddress(url.searchParams.get('address'));
    // an unpublished room, a room that cannot be read and a host without rooms all look the same from here
    let room: PublicRoom | null = null;
    if (read && address) {
      try {
        room = await read(address);
      } catch {
        room = null;
      }
    }
    if (url.searchParams.get('image')) {
      return new Response(shareImage(room ? cardOf(room) : GAME_CARD), { status: 200, headers: { 'content-type': 'image/png', 'cache-control': room ? 'public, max-age=300' : 'public, max-age=60' } });
    }
    return new Response(sharePage(origin, address, room), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  };
}
