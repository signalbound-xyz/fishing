/** The account menu as data: who it says is signed in, and what it offers them. */
import { describe, expect, it } from 'vitest';
import { accountMenu, accountSig, safeAvatar, sameAccount, type AccountSelf } from './accountMenu';

const A = '0x92b7A1c4D5e6F708192a3B4c5D6e7F8091a2b8C7';
const B = '0x1111111111111111111111111111111111111111';
const EXPLORER = 'https://testnet.fluentscan.xyz';
const signedIn = (over: Partial<AccountSelf> = {}): AccountSelf => ({ address: A, kind: 'smart', xHandle: null, avatarUrl: null, explorer: EXPLORER, local: false, canConnect: true, ...over });
const ids = (self: AccountSelf): string[][] => accountMenu(self).groups.map((g) => g.map((i) => i.id));

describe('who the account menu says is signed in', () => {
  it('is the X handle when Fluent Connect knows one, with the short address under it', () => {
    const m = accountMenu(signedIn({ xHandle: 'pond_angler' }));
    expect(m).toMatchObject({ name: '@pond_angler', short: '0x92b7…b8C7', address: A, type: 'Fluent ID' });
  });

  it('is the short address when there is no handle: nothing is made up', () => {
    const m = accountMenu(signedIn());
    expect(m).toMatchObject({ name: '0x92b7…b8C7', short: null, avatar: null });
  });

  it('is the short address for a handle X could not have given', () => {
    for (const xHandle of ['', 'has space', 'way_too_long_for_a_handle', 'a/b', '../x', 'javascript:alert(1)']) {
      const m = accountMenu(signedIn({ xHandle }));
      expect(m.name, xHandle).toBe('0x92b7…b8C7');
      expect(m.groups.flat().some((i) => i.id === 'x'), xHandle).toBe(false);
    }
  });

  it('names the kind of account, and leaves it out when the widget did not say', () => {
    expect(accountMenu(signedIn({ kind: 'smart' })).type).toBe('Fluent ID');
    expect(accountMenu(signedIn({ kind: 'eoa' })).type).toBe('External wallet');
    expect(accountMenu(signedIn({ kind: undefined })).type).toBeNull();
  });

  it('shows a picture only from an https address', () => {
    expect(accountMenu(signedIn({ avatarUrl: 'https://pbs.twimg.com/profile_images/1/a.jpg' })).avatar).toBe('https://pbs.twimg.com/profile_images/1/a.jpg');
    for (const bad of ['http://example.com/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', 'not a url', '', null, undefined, 7, `https://example.com/${'a'.repeat(3000)}`]) expect(safeAvatar(bad), String(bad).slice(0, 40)).toBeNull();
  });
});

describe('what the account menu offers', () => {
  it('is the pages, the account, and Log out set apart at the end', () => {
    expect(ids(signedIn({ xHandle: 'pond_angler' }))).toEqual([['room', 'stats'], ['manage', 'copy', 'x', 'explorer'], ['logout']]);
    const last = accountMenu(signedIn()).groups.at(-1)!;
    expect(last).toEqual([{ id: 'logout', label: 'Log out', danger: true }]);
  });

  it('links My Room and My Stats to their pages', () => {
    const [pages] = accountMenu(signedIn()).groups;
    expect(pages).toEqual([
      { id: 'room', label: 'My Room', href: '#/room' },
      { id: 'stats', label: 'My Stats', href: '#/profile' },
    ]);
  });

  it('has View on X only with a linked handle, and the link is built from the cleaned handle', () => {
    expect(ids(signedIn())[1]).toEqual(['manage', 'copy', 'explorer']);
    const x = accountMenu(signedIn({ xHandle: '@pond_angler' })).groups[1].find((i) => i.id === 'x');
    expect(x).toEqual({ id: 'x', label: 'View on X', href: 'https://x.com/pond_angler', external: true });
  });

  it('links the wallet to the block explorer of the network, when there is one', () => {
    const e = accountMenu(signedIn()).groups[1].find((i) => i.id === 'explorer');
    expect(e).toMatchObject({ href: `${EXPLORER}/address/${A}`, external: true });
    expect(ids(signedIn({ explorer: null }))[1]).toEqual(['manage', 'copy']);
  });

  it('offers no account actions and no Log out to the local game', () => {
    const self: AccountSelf = { address: null, xHandle: null, avatarUrl: null, explorer: EXPLORER, local: true, canConnect: true };
    expect(accountMenu(self)).toMatchObject({ name: 'Local angler', type: 'Local game', address: null, avatar: null });
    expect(ids(self)).toEqual([['room', 'stats'], ['connect']]);
    expect(ids({ ...self, canConnect: false })).toEqual([['room', 'stats']]);
  });
});

describe('another account', () => {
  it('is another menu: nothing of the last player is in it', () => {
    const first = accountMenu(signedIn({ xHandle: 'pond_angler', avatarUrl: 'https://example.com/a.png' }));
    // the wallet changed and the widget has not said anything about the new person yet
    const second = accountMenu(signedIn({ address: B, kind: 'eoa' }));
    const text = JSON.stringify(second);
    expect(text).not.toContain('pond_angler');
    expect(text).not.toContain(first.address!);
    expect(text).not.toContain('example.com');
    expect(second).toMatchObject({ name: '0x1111…1111', type: 'External wallet', avatar: null });
  });

  it('is told from the same one whatever the letter case of the address', () => {
    expect(sameAccount(A, A.toLowerCase())).toBe(true);
    expect(sameAccount(A, B)).toBe(false);
    expect(sameAccount(A, null)).toBe(false);
    expect(sameAccount(null, undefined)).toBe(true);
  });

  it('changes what the menu is drawn from, and so does a handle that arrives later', () => {
    expect(accountSig(signedIn())).toBe(accountSig(signedIn({ address: A.toLowerCase() })));
    expect(accountSig(signedIn())).not.toBe(accountSig(signedIn({ address: B })));
    expect(accountSig(signedIn())).not.toBe(accountSig(signedIn({ xHandle: 'pond_angler' })));
    expect(accountSig(signedIn())).not.toBe(accountSig(signedIn({ kind: 'eoa' })));
  });
});
