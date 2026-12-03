/**
 * What the Season Hunt keeps in the browser, and under which names.
 *
 * A hunt contract numbers its seasons from zero, and so does the one that replaces it: season 0 of one hunt is not
 * season 0 of the next. So everything remembered about a hunt is kept under the chain and the contract it belongs
 * to, and what is an account's own under the account as well. A page that talks to a new hunt finds nothing of the
 * old one under its own names, and what the old names held is cleared, not carried over.
 *
 * Only names are worked out here: reading and writing is done where the values are used (play/hunt.ts,
 * play/winSound.ts).
 */

const PREFIX = 'onchain-fishing:hunt-';

/** `20994:0xdd9d…`: one hunt contract on one chain. */
export const huntScope = (chainId: number, hunt: string): string => `${chainId}:${hunt.toLowerCase()}`;

/** Whether the player has the hunt switched on at the pond. */
export const armedKey = (scope: string): string => `${PREFIX}armed:${scope}`;
/** Seasonal casts whose result is not known or not recorded yet; each carries the account that made it. */
export const attemptsKey = (scope: string): string => `${PREFIX}attempts:${scope}`;
/** The wins of `account` whose sound was played already. */
export const winsHeardKey = (scope: string, account: string): string => `${PREFIX}wins-heard:${scope}:${account.toLowerCase()}`;

const ADDRESS = '0x[0-9a-fA-F]{40}';
/**
 * The names used before a hunt could be replaced: the switch under no contract at all, the pending casts under a
 * contract and no chain, the heard wins under a chain and no contract.
 */
const STALE = [new RegExp(`^${PREFIX}armed$`), new RegExp(`^${PREFIX}attempts:${ADDRESS}$`), new RegExp(`^${PREFIX}wins-heard:\\d+:${ADDRESS}$`)];

/**
 * Of the names in a browser's storage, the hunt's own from before the scoped ones: they say nothing true about the
 * hunt the page talks to now and are removed. Every other name, the game's own and other hunts' scoped ones
 * included, is left alone.
 */
export const staleHuntKeys = (keys: readonly string[]): string[] => keys.filter((k) => STALE.some((re) => re.test(k)));
