/**
 * The account menu of the header as data: who is signed in, and what the menu offers them. Everything in it is
 * read from the sign-in as it is now, so another account is another menu: nothing of the last player is kept.
 *
 * A name is the X handle Fluent Connect reports for the signed-in person, or the short address; a picture is the
 * one Fluent Connect reports, or none. Nothing is made up for an account that has neither.
 */
import { cleanHandle, shortAddress } from './accountName';

export interface AccountSelf {
  /** The signed-in account; null when nobody is signed in (the local game). */
  address: string | null;
  /** "smart" for a Fluent ID, "eoa" for an External wallet. */
  kind?: 'smart' | 'eoa';
  xHandle: string | null;
  avatarUrl: string | null;
  /** The block explorer of the network, without a trailing slash; null where there is none. */
  explorer: string | null;
  /** The local game: progress in this browser, signing in optional. */
  local: boolean;
  /** Fluent Connect is configured, so there is a way to sign in. */
  canConnect: boolean;
}

export type AccountAction = 'room' | 'stats' | 'manage' | 'copy' | 'x' | 'explorer' | 'logout' | 'connect';

export interface AccountItem {
  id: AccountAction;
  label: string;
  /** A link: inside the game (`#/…`) or, with `external`, to another site in a new tab. */
  href?: string;
  external?: boolean;
  /** Set apart from the rest and coloured as something that ends the session. */
  danger?: boolean;
}

export interface AccountMenu {
  /** What the button and the top of the menu call the player. */
  name: string;
  /** The second line under a handle: the short address. Null when the name is the address already, or there is none. */
  short: string | null;
  address: string | null;
  /** "Fluent ID", "External wallet", "Local game"; null when the widget did not say. */
  type: string | null;
  /** A picture to show, or null for the neutral icon. */
  avatar: string | null;
  /** The actions, in groups: a line is drawn between two groups. */
  groups: AccountItem[][];
}

/** A picture address the page may load: https only. Anything else is no picture. */
export function safeAvatar(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > 2048) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

const TYPES: Record<string, string> = { smart: 'Fluent ID', eoa: 'External wallet' };

export function accountMenu(self: AccountSelf): AccountMenu {
  const pages: AccountItem[] = [
    { id: 'room', label: 'My Room', href: '#/room' },
    { id: 'stats', label: 'My Stats', href: '#/profile' },
  ];
  if (!self.address) {
    return {
      name: self.local ? 'Local angler' : 'Not signed in',
      short: null,
      address: null,
      type: self.local ? 'Local game' : null,
      avatar: null,
      groups: [self.local ? pages : [], self.canConnect ? [{ id: 'connect' as const, label: 'Connect with Fluent' }] : []].filter((g) => g.length > 0),
    };
  }
  const handle = cleanHandle(self.xHandle);
  const wallet: AccountItem[] = [
    { id: 'manage', label: 'Manage account' },
    { id: 'copy', label: 'Copy wallet address' },
  ];
  // only a handle X could have given: the link is built from it
  if (handle) wallet.push({ id: 'x', label: 'View on X', href: `https://x.com/${handle}`, external: true });
  if (self.explorer) wallet.push({ id: 'explorer', label: 'View in block explorer', href: `${self.explorer}/address/${self.address}`, external: true });
  return {
    name: handle ? `@${handle}` : shortAddress(self.address),
    short: handle ? shortAddress(self.address) : null,
    address: self.address,
    type: self.kind ? TYPES[self.kind] : null,
    avatar: safeAvatar(self.avatarUrl),
    groups: [pages, wallet, [{ id: 'logout', label: 'Log out', danger: true }]],
  };
}

/** Everything the menu is drawn from, as one string: it is drawn again when this changes. */
export const accountSig = (self: AccountSelf): string => JSON.stringify([self.address?.toLowerCase() ?? null, self.kind ?? null, cleanHandle(self.xHandle), safeAvatar(self.avatarUrl), self.explorer, self.local, self.canConnect]);

/** Is this the same signed-in account as before (a menu that is open closes when it is not). */
export const sameAccount = (a: string | null | undefined, b: string | null | undefined): boolean => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
