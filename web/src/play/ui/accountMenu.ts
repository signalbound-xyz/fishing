/**
 * The account menu: one small button in the header in place of the player's name and a Log out button, and
 * behind it who is signed in (the X handle when Fluent Connect knows one, the short address, the kind of account)
 * and what they can do about it. What it shows and offers is game/accountMenu.ts; this file draws it.
 *
 * It is drawn from the sign-in as it is at that moment. When the account changes under an open menu, the menu
 * closes: it was opened for somebody else.
 */
import { EXPLORER_URL } from '../../config';
import { FLUENT_CONFIGURED } from '../../fluent';
import { accountMenu, accountSig, sameAccount, type AccountItem, type AccountMenu, type AccountSelf } from '../../game/accountMenu';
import { state } from '../../store';
import { h, icon } from '../../ui/dom';
import type { HeaderHandlers } from '../../ui/header';
import { definePop, popButton, type PopApi } from '../../ui/popover';
import { toast } from '../../ui/toast';
import { CHAIN } from '../ops';
import { badge } from '../../ui/badge';

const self = (): AccountSelf => ({
  address: state.wallet?.address ?? null,
  kind: state.wallet?.kind,
  xHandle: state.xHandle,
  avatarUrl: state.avatarUrl,
  explorer: EXPLORER_URL ?? null,
  local: !CHAIN,
  canConnect: FLUENT_CONFIGURED,
});

/** Part of the header's render signature: the button shows the account's picture. */
export const accountButtonSig = (): string => accountSig(self());

let handlers: HeaderHandlers | null = null;
/** The account the open menu was drawn for. */
let openedFor: string | null = null;

/** The player's own picture when there is one; the neutral angler otherwise, and whenever the picture fails to load. */
function face(m: AccountMenu, cls: string): HTMLElement {
  const box = h('span', { class: cls, attrs: { 'aria-hidden': 'true' } });
  const plain = (): void => box.replaceChildren(icon('angler'));
  if (!m.avatar) {
    plain();
    return box;
  }
  const img = h('img', { attrs: { src: m.avatar, alt: '', width: '24', height: '24', decoding: 'async', referrerpolicy: 'no-referrer' } });
  img.addEventListener('error', plain);
  box.append(img);
  return box;
}

async function copyAddress(address: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(address);
    toast('Wallet address copied', 'ok');
  } catch {
    // no clipboard here (an insecure page, a refused permission): the address is said, to be copied by hand
    toast(`Could not copy. Your address: ${address}`, 'err', 9000);
  }
}

function act(item: AccountItem, m: AccountMenu, api: PopApi): void {
  const on = handlers;
  switch (item.id) {
    case 'manage':
      api.close();
      return on?.openAccount();
    case 'connect':
      api.close();
      return on?.connectFluent();
    case 'logout':
      api.close();
      return on?.disconnect();
    case 'copy':
      api.close(true);
      if (m.address) void copyAddress(m.address);
      return;
    default:
      // a link: it goes where it goes; a link to the page that is open already changes nothing, so the menu is put away here
      api.close();
  }
}

function entry(item: AccountItem, m: AccountMenu, api: PopApi): HTMLElement {
  const cls = item.danger ? 'pop-item danger' : 'pop-item';
  const mark = item.external ? h('span', { class: 'pop-out', attrs: { 'aria-hidden': 'true' }, text: '↗' }) : null;
  if (item.href) {
    return h(
      'a',
      { class: cls, attrs: { role: 'menuitem', href: item.href, 'data-act': item.id, ...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, onclick: () => act(item, m, api) },
      item.label,
      mark,
    );
  }
  return h('button', { class: cls, attrs: { type: 'button', role: 'menuitem', 'data-act': item.id }, onclick: () => act(item, m, api) }, item.label);
}

definePop({
  id: 'account',
  label: 'Account',
  role: 'menu',
  // closed, it holds nothing: the next person to sign in here finds no trace of this one on the page
  forget: true,
  sig: () => accountSig(self()),
  alive: () => sameAccount(openedFor, state.wallet?.address),
  fill(el, api) {
    const m = accountMenu(self());
    openedFor = m.address;
    const groups = m.groups.map((g) => h('div', { class: 'pop-group', attrs: { role: 'none' } }, ...g.map((i) => entry(i, m, api))));
    el.replaceChildren(
      h(
        'div',
        { class: 'acct-head' },
        face(m, 'acct-face'),
        h(
          'div',
          { class: 'acct-who' },
          h('span', { class: 'acct-name', text: m.name, title: m.address ?? undefined }),
          m.short ? h('span', { class: 'acct-addr', text: m.short, title: m.address ?? undefined }) : null,
          m.type ? badge(m.type, { small: true, class: 'acct-type' }) : null,
        ),
      ),
      ...groups,
    );
  },
});

/** The button: the account's face and a small caret. The name is in the menu, and in the button's hint. */
export function accountButton(on: HeaderHandlers): HTMLElement {
  handlers = on;
  const m = accountMenu(self());
  return popButton('account', 'header', { class: 'util-btn util-account', label: `Account: ${m.name}`, title: `Account · ${m.name}` }, face(m, 'util-face'), icon('caret'));
}
