/**
 * The sound of a Season Hunt won. It is played for a win the chain has made final, never for a cast that is still
 * waiting for its result or for a catch that may yet be overtaken, and once: what was heard is noted in the
 * browser, so neither a reload nor the next visit plays it again.
 */
import { audio } from '../audio';
import { unheardWins } from '../audio/cues';
import { winsHeardKey } from '../game/huntStore';
import { state } from '../store';
import { HUNT_SCOPE, hunts, isFinal } from './hunt';

// per hunt contract: season 0 of the hunt before this one is another season
const key = (me: string): string => winsHeardKey(HUNT_SCOPE, me);

export function hearHuntWins(): void {
  const me = state.wallet?.address.toLowerCase();
  if (!me || !hunts.loaded) return;
  // final, and this account's: the winner the contract names once nothing can come before it
  const won = hunts.list.filter((s) => s.winner?.player.toLowerCase() === me && isFinal(s));
  if (!won.length) return;
  try {
    const fresh = unheardWins(won.map((s) => String(s.id)), localStorage.getItem(key(me)));
    if (!fresh.length) return;
    // a prize already claimed is old news: noted, not played. For the rest the sound has to be heard to count:
    // with the sound off, or before the player has touched the page, it waits for the next look
    const news = won.some((s) => fresh.includes(String(s.id)) && !s.paid);
    if (news && !audio.play('seasonWin', { late: 4000 })) return;
    localStorage.setItem(key(me), JSON.stringify(won.map((s) => String(s.id))));
  } catch {
    // no storage: the sound is not worth playing on every look
  }
}
