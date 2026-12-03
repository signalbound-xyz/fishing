/**
 * What an account is called on the page: its X (Twitter) handle when one is known, its short address otherwise.
 *
 * A name is for reading only. Links, contract calls and ownership go by the address, whatever is shown; the
 * address stays in the hint of every name. Today the only handle the page can know is the signed-in player's own:
 * Fluent Connect reports the X account linked to the person who is signed in, and has no way to ask about
 * another address. So other anglers are shown by address.
 */
export const shortAddress = (a: string): string => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A handle as X could have given it, without the @; null for anything else. */
export function cleanHandle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.startsWith('@') ? raw.slice(1) : raw;
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
}

/** Who is signed in, as far as names go. */
export interface Self {
  address?: string | null;
  /** The signed-in person's X handle, cleaned; null when there is none. */
  xHandle?: string | null;
}

/** The X handle known for `address`, without the @; null when none is. */
export function handleOf(address: string, self: Self): string | null {
  if (!self.address || !self.xHandle) return null;
  return self.address.toLowerCase() === address.toLowerCase() ? cleanHandle(self.xHandle) : null;
}

/** `@handle` when one is known for the account, its short address otherwise. */
export function accountName(address: string, self: Self): string {
  const handle = handleOf(address, self);
  return handle ? `@${handle}` : shortAddress(address);
}
