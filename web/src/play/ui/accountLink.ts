/**
 * An account, wherever the game names one (the winner of a Season Hunt, a row of the weekly log, a tournament
 * table): its short address, leading to that angler's Trophy Room. One helper, so an account reads and behaves
 * the same on every page. The block explorer is a second, separate link where a page wants one.
 */
import { EXPLORER_URL, LOCAL_GAME } from '../../config';
import { h, shortAddr } from '../../ui/dom';
import { roomHash } from '../room';

/** `name` is what is shown: the short address unless the page has a better word ("You"). */
export function accountLink(address: string, name: string = shortAddr(address)): HTMLElement | string {
  // the local game has no accounts, and so no rooms to visit
  if (LOCAL_GAME) return name;
  return h('a', { class: 'addr-link', text: name, title: `${address} · open this angler’s Trophy Room`, attrs: { href: roomHash(address) } });
}

/** The same account in the block explorer; null where the network has none. */
export function accountExplorerLink(address: string, text = 'Explorer ↗'): HTMLElement | null {
  if (!EXPLORER_URL) return null;
  return h('a', { class: 'addr-link addr-explorer', text, title: `${address} · open in the block explorer`, attrs: { href: `${EXPLORER_URL}/address/${address}`, target: '_blank', rel: 'noopener noreferrer' } });
}
