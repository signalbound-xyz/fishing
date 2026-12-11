/**
 * Loading blocks for everything that belongs to the signed-in player. While the sign-in is being restored, or the
 * account's state is being read for the first time, a block that would show the player's own numbers shows blank
 * boxes of about the same size instead: neither a guest's "connect" prompt nor an empty save's defaults, which
 * would both be replaced a moment later. The rule is the header's (`playerLoading`), so the page fills in at once.
 */
import type { Waiting } from '../../ui/dom';
import { playerLoading } from './header';

type Child = Node | string | null;

export const playerWaits = (): boolean => playerLoading(Date.now());

/** For `mount`: draw `view` while the player's state is not known. */
export const whilePlayerLoads = (view: () => Child | Child[]): Waiting => ({ wait: playerWaits, view });

export { blank, blankBox, blankBtn, panelSkeleton } from '../../ui/skeleton';
