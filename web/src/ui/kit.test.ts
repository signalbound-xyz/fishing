// @vitest-environment happy-dom
/**
 * The interface kit (button, badge, fields, tabs, fold, modal): what each builder puts on the page. The look is
 * CSS and is checked in Storybook; here is what a page and a screen reader rely on: the classes, the states said
 * through attributes, and what a press does.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { badge, badgeClass, rarityTone } from './badge';
import { button, buttonClass, linkButton, setBusy, textButton, textLink } from './button';
import { confirmDialog } from './confirm';
import { TIP, icon } from './dom';
import { checkbox, field, slider, textInput } from './field';
import { foldHead } from './fold';
import { modalRows, openModal } from './modal';
import { emptyNote, notice } from './panel';
import { blankBtn, panelSkeleton } from './skeleton';
import { segmented, setActiveTab, tabs } from './tabs';

afterEach(() => document.body.replaceChildren());

const press = (el: Element, key: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

describe('button', () => {
  it('is a plain button by default and never submits a form', () => {
    const b = button({ text: 'Buy' });
    expect(b.className).toBe('btn');
    expect(b.type).toBe('button');
    expect(b.textContent).toBe('Buy');
  });

  it('takes its look from the options and its place from `class`', () => {
    expect(buttonClass({ variant: 'primary', size: 'lg', class: 'cast' })).toBe('btn btn-primary btn-lg cast');
    expect(buttonClass({ variant: 'gold', size: 'sm' })).toBe('btn btn-gold btn-sm');
    expect(buttonClass({ variant: 'ghost' })).toBe('btn btn-ghost');
    expect(buttonClass({ variant: 'danger' })).toBe('btn btn-danger');
  });

  it('cannot be pressed while its action is on its way, and says it is busy', () => {
    const onclick = vi.fn();
    const b = button({ text: 'Buying…', busy: true, onclick });
    expect(b.disabled).toBe(true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.classList.contains('busy')).toBe(true);
  });

  it('setBusy turns a kept button to busy and back without deciding whether it is allowed', () => {
    const b = button({ text: 'Claim' });
    setBusy(b, true);
    expect([b.disabled, b.getAttribute('aria-busy'), b.classList.contains('busy')]).toEqual([true, 'true', true]);
    setBusy(b, false);
    expect([b.getAttribute('aria-busy'), b.classList.contains('busy')]).toEqual([null, false]);
    // the caller says whether the action is allowed again
    expect(b.disabled).toBe(true);
  });

  it('says whether a switch is on', () => {
    expect(button({ text: 'Only saved', pressed: true }).getAttribute('aria-pressed')).toBe('true');
    expect(button({ text: 'Only saved', pressed: false }).getAttribute('aria-pressed')).toBe('false');
    expect(button({ text: 'Buy' }).hasAttribute('aria-pressed')).toBe(false);
  });

  it('lays out an icon before the text, and only then', () => {
    const b = button({ text: 'Settings' }, icon('gear'));
    expect(b.classList.contains('btn-icon')).toBe(true);
    expect(b.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(button({ text: 'B' }, 'A').classList.contains('btn-icon')).toBe(false);
  });

  it('keeps its hint where the game\'s tooltip reads it, not in `title`', () => {
    const b = button({ text: 'Buy', disabled: true, title: 'Not enough PEARL' });
    expect(b.getAttribute(TIP)).toBe('Not enough PEARL');
    expect(b.hasAttribute('title')).toBe(false);
  });

  it('calls onclick', () => {
    const onclick = vi.fn();
    button({ text: 'Buy', onclick }).click();
    expect(onclick).toHaveBeenCalledTimes(1);
  });

  it('a link drawn as a button goes somewhere; an outside one does not hand over the opener', () => {
    const a = linkButton({ href: '#/room', text: 'Open', variant: 'primary' });
    expect([a.tagName, a.getAttribute('href'), a.className]).toEqual(['A', '#/room', 'btn btn-primary']);
    expect(a.hasAttribute('target')).toBe(false);
    const out = linkButton({ href: 'https://example.org', external: true, text: 'Explorer' });
    expect([out.target, out.rel]).toEqual(['_blank', 'noopener noreferrer']);
  });

  it('a link in running text goes somewhere; an outside one opens apart', () => {
    const a = textLink({ href: '#/tackle', text: 'Tackle shop →', inline: true, id: 'to-shop' });
    expect([a.tagName, a.className, a.getAttribute('href'), a.id, a.hasAttribute('target')]).toEqual(['A', 'link link-inline', '#/tackle', 'to-shop', false]);
    const out = textLink({ href: 'https://example.org/tx/1', text: 'Transaction ↗', external: true, class: 'small' });
    expect([out.className, out.target, out.rel]).toEqual(['link small', '_blank', 'noopener noreferrer']);
  });

  it('an action that reads as a link says what it opens', () => {
    const t = textButton({ text: 'How scores are counted', expanded: false, controls: 'how', inline: true, onclick: () => undefined });
    expect([t.className, t.type, t.getAttribute('aria-expanded'), t.getAttribute('aria-controls')]).toEqual(['link link-inline', 'button', 'false', 'how']);
  });
});

describe('badge', () => {
  it('is neutral by default; a tone, a fill and a size are classes', () => {
    expect(badgeClass()).toBe('badge');
    expect(badgeClass({ tone: 'neutral' })).toBe('badge');
    expect(badgeClass({ tone: 'warn', solid: true, small: true, class: 'tk-badge' })).toBe('badge badge-warn badge-solid badge-sm tk-badge');
  });

  it('puts an icon before the text', () => {
    const b = badge('Locked', { tone: 'dim' }, icon('lock'));
    expect(b.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(b.textContent).toBe('Locked');
  });

  it('names a rarity by its number and never leaves the six', () => {
    expect([rarityTone(0), rarityTone(5), rarityTone(-3), rarityTone(9)]).toEqual(['r0', 'r5', 'r0', 'r5']);
  });
});

describe('fields', () => {
  it('a text field has a name for a screen reader and reports what is typed', () => {
    const oninput = vi.fn();
    const i = textInput({ label: 'Species', placeholder: 'Find a species', kind: 'search', oninput });
    expect([i.className, i.type, i.getAttribute('aria-label'), i.placeholder]).toEqual(['input', 'search', 'Species', 'Find a species']);
    i.value = 'pike';
    i.dispatchEvent(new Event('input'));
    expect(oninput.mock.calls[0][0]).toBe('pike');
  });

  it('a number is typed as text with the decimal keyboard, right aligned', () => {
    const i = textInput({ label: 'Amount', kind: 'number', value: '1.5', size: 'sm' });
    expect([i.className, i.type, i.getAttribute('inputmode'), i.value]).toEqual(['input input-num input-sm', 'text', 'decimal', '1.5']);
  });

  it('a value that cannot be accepted is said to be invalid', () => {
    expect(textInput({ label: 'Amount', invalid: true }).getAttribute('aria-invalid')).toBe('true');
    expect(textInput({ label: 'Amount' }).hasAttribute('aria-invalid')).toBe(false);
  });

  it('a field shows its name and one line under the control: the error before the hint', () => {
    const f = field({ label: 'BLEND to change', hint: 'At least 0.01', error: 'More than you have' }, textInput({ label: 'BLEND to change' }));
    expect(f.querySelector('.field-label')?.textContent).toBe('BLEND to change');
    expect([...f.querySelectorAll('.field-hint')].map((x) => [x.textContent, x.getAttribute('role')])).toEqual([['More than you have', 'alert']]);
    expect(field({ label: 'A', hint: 'At least 0.01' }).querySelector('.field-hint')?.textContent).toBe('At least 0.01');
  });

  it('a checkbox is a native one inside its label', () => {
    const onchange = vi.fn();
    const c = checkbox({ label: 'Ambient sound', checked: true, onchange });
    expect([c.el.tagName, c.el.className, c.input.type, c.input.checked]).toEqual(['LABEL', 'check', 'checkbox', true]);
    c.input.checked = false;
    c.input.dispatchEvent(new Event('change'));
    expect(onchange).toHaveBeenCalledWith(false);
  });

  it('a slider reports numbers', () => {
    const oninput = vi.fn();
    const s = slider({ label: 'Volume', min: 0, max: 100, step: 5, value: 60, oninput });
    expect([s.className, s.type, s.getAttribute('aria-label'), s.value]).toEqual(['range', 'range', 'Volume', '60']);
    s.value = '35';
    s.dispatchEvent(new Event('input'));
    expect(oninput).toHaveBeenCalledWith(35);
  });
});

describe('tabs', () => {
  const items = [
    { id: 'keepnet', label: 'Keepnet', count: '12' },
    { id: 'daily', label: 'Daily', ready: true },
  ] as const;

  it('are buttons in a tablist, the open one selected', () => {
    const onpick = vi.fn();
    const row = tabs({ label: 'Pond', items, active: 'keepnet', onpick });
    expect([row.tagName, row.getAttribute('role'), row.getAttribute('aria-label')]).toEqual(['DIV', 'tablist', 'Pond']);
    const [a, b] = [...row.querySelectorAll<HTMLElement>('.tab')];
    expect([a.getAttribute('aria-selected'), a.className, a.querySelector('.tab-n')?.textContent]).toEqual(['true', 'tab active', '12']);
    expect([b.getAttribute('aria-selected'), b.className]).toEqual(['false', 'tab tab-ready']);
    b.click();
    expect(onpick).toHaveBeenCalledWith('daily');
  });

  it('are links in a nav when they are pages, the open one the current page', () => {
    const row = tabs({ label: 'My Room', active: 'stats', items: [{ id: 'room', label: 'Trophy Room', href: '#/room' }, { id: 'stats', label: 'My Stats', href: '#/profile' }] });
    expect([row.tagName, row.hasAttribute('role')]).toEqual(['NAV', false]);
    expect([...row.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([['#/room', null], ['#/profile', 'page']]);
  });

  it('setActiveTab moves the open tab of a kept row', () => {
    const row = tabs({ label: 'Pond', items, active: 'keepnet' });
    setActiveTab(row, 'daily');
    expect([...row.querySelectorAll('.tab')].map((t) => [t.classList.contains('active'), t.getAttribute('aria-selected')])).toEqual([[false, 'false'], [true, 'true']]);
  });

  it('chips are the same tabs in another dress', () => {
    expect(tabs({ label: 'Sections', kind: 'chips', class: 'dex-nav', items, active: null }).className).toBe('tabs tabs-chips dex-nav');
  });
});

describe('segmented switch', () => {
  const make = (onpick = vi.fn()) => ({ onpick, s: segmented({ label: 'Scope', value: 'week', options: [{ value: 'week', label: 'This week' }, { value: 'all', label: 'All time' }], onpick }) });

  it('is a radio group with one stop for Tab: the chosen option', () => {
    const { s } = make();
    document.body.append(s.el);
    expect([s.el.getAttribute('role'), s.el.getAttribute('aria-label')]).toEqual(['radiogroup', 'Scope']);
    expect([...s.el.querySelectorAll<HTMLElement>('.seg-opt')].map((b) => [b.getAttribute('aria-checked'), b.tabIndex])).toEqual([['true', 0], ['false', -1]]);
  });

  it('a press and the arrow keys choose; `set` moves the mark', () => {
    const { s, onpick } = make();
    document.body.append(s.el);
    const [week, all] = [...s.el.querySelectorAll<HTMLElement>('.seg-opt')];
    all.click();
    expect(onpick).toHaveBeenLastCalledWith('all');
    s.set('all');
    expect([week.getAttribute('aria-checked'), all.getAttribute('aria-checked'), all.classList.contains('active')]).toEqual(['false', 'true', true]);
    all.focus();
    press(all, 'ArrowLeft');
    expect(onpick).toHaveBeenLastCalledWith('week');
    expect(document.activeElement).toBe(week);
  });
});

describe('fold heading', () => {
  it('says whether its part is open and where its arrow stands', () => {
    const ontoggle = vi.fn();
    const head = foldHead({ open: false, ontoggle, controls: 'how', class: 'dex-fold' }, 'How scores are counted');
    expect([head.className, head.type, head.getAttribute('aria-expanded'), head.getAttribute('aria-controls')]).toEqual(['fold-head dex-fold', 'button', 'false', 'how']);
    expect(head.firstElementChild?.className).toBe('fold-caret');
    head.click();
    expect(ontoggle).toHaveBeenCalledTimes(1);
    const end = foldHead({ open: true, ontoggle, caret: 'end' }, 'River');
    expect([end.getAttribute('aria-expanded'), end.lastElementChild?.className]).toEqual(['true', 'fold-caret']);
  });
});

describe('modal', () => {
  it('opens over the page with a name, and leaves nothing behind when it closes', () => {
    const onclose = vi.fn();
    const m = openModal({ title: 'Northern Pike', size: 'md', body: [modalRows([['Weight', '4.82 kg']])], actions: (close) => [button({ text: 'Close', onclick: close })], onclose });
    expect([m.el.open, m.el.className, m.el.getAttribute('aria-label')]).toEqual([true, 'modal modal-md', 'Northern Pike']);
    expect(m.el.querySelector('.modal-title')?.textContent).toBe('Northern Pike');
    expect([...m.el.querySelectorAll('dt, dd')].map((x) => x.textContent)).toEqual(['Weight', '4.82 kg']);
    m.el.querySelector<HTMLButtonElement>('.modal-actions .btn')!.click();
    expect(document.querySelector('dialog')).toBeNull();
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it('a question is answered yes only by its confirm button', async () => {
    const yes = confirmDialog({ title: 'Buy Carbon Rod?', rows: [['Price', '2,400 PEARL']], note: 'A purchase cannot be taken back.', confirm: 'Buy' });
    const box = document.querySelector<HTMLDialogElement>('dialog.modal.confirm')!;
    const [cancel, confirm] = [...box.querySelectorAll<HTMLButtonElement>('.modal-actions .btn')];
    expect([cancel.textContent, cancel.hasAttribute('autofocus'), confirm.textContent, confirm.className]).toEqual(['Cancel', true, 'Buy', 'btn btn-primary']);
    expect(box.querySelector('.modal-note')?.textContent).toBe('A purchase cannot be taken back.');
    confirm.click();
    expect(await yes).toBe(true);

    const no = confirmDialog({ title: 'Buy Carbon Rod?', confirm: 'Buy' });
    document.querySelector<HTMLDialogElement>('dialog.modal.confirm')!.close();
    expect(await no).toBe(false);
    expect(document.querySelector('dialog')).toBeNull();
  });
});

describe('panels and loading blocks', () => {
  it('the words of an empty list and a remark are one element each', () => {
    expect([emptyNote('Nothing yet', 'room-empty').className, emptyNote('Nothing yet').tagName]).toEqual(['empty room-empty', 'P']);
    expect(notice(badge('Demo', { tone: 'warn' }), ' Generated.').className).toBe('notice small');
  });

  it('a blank block is hidden from a screen reader and cannot be pressed', () => {
    const b = blankBtn('Claim', { variant: 'primary', size: 'sm' }) as HTMLButtonElement;
    expect([b.className, b.disabled, b.getAttribute('aria-hidden'), b.tabIndex]).toEqual(['btn btn-primary btn-sm skel', true, 'true', -1]);
    const p = panelSkeleton('Loading your keepnet', { line: '12 fish', boxes: 3, height: 48 });
    expect([p.getAttribute('role'), p.getAttribute('aria-busy'), p.getAttribute('aria-label'), p.querySelectorAll('.sk-box').length]).toEqual(['status', 'true', 'Loading your keepnet', 3]);
  });
});
