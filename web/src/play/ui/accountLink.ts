/**
 * An account, wherever the game names one (the winner of a Season Hunt, a row of the weekly log, a tournament
 * table): its X handle when one is known, else its short address, leading to that angler's Trophy Room. One helper, so an account reads and behaves
 * the same on every page. The block explorer is a second, separate link where a page wants one.
 */
import { EXPLORER_URL, LOCAL_GAME } from '../../config';
import { accountName as nameFor } from '../../game/accountName';
import { state } from '../../store';
import { h } from '../../ui/dom';
import { roomHash } from '../room';

/** What an account is called: its X handle when one is known (the signed-in player's own), else its short address. */
export const accountName = (address: string): string => nameFor(address, { address: state.wallet?.address, xHandle: state.xHandle });

/** Part of a render signature wherever accounts are named: a name can arrive after the page is drawn. */
export const nameSig = (): string | null => state.xHandle;

/** `name` is what is shown: the account's name unless the page has a better word ("You"). */
export function accountLink(address: string, name: string = accountName(address)): HTMLElement | string {
  // the local game has no accounts, and so no rooms to visit
  if (LOCAL_GAME) return name;
  return h('a', { class: 'addr-link', text: name, title: `${address} · open this angler’s Trophy Room`, attrs: { href: roomHash(address) } });
}

/** The same account in the block explorer; null where the network has none. */
export function accountExplorerLink(address: string, text = 'Explorer ↗'): HTMLElement | null {
  if (!EXPLORER_URL) return null;
  return h('a', { class: 'addr-link addr-explorer', text, title: `${address} · open in the block explorer`, attrs: { href: `${EXPLORER_URL}/address/${address}`, target: '_blank', rel: 'noopener noreferrer' } });
}
