/**
 * Choosing one of a few: tabs for the parts of a page, a segmented switch for a setting.
 * The look is in styles/kit.css (`.tabs`, `.seg-ctl`); the catalogue is in Storybook (Kit / Tabs, Kit / Segmented).
 */
import { h } from './dom';
import { stepIndex } from './popoverRules';

export interface TabItem<K extends string> {
  id: K;
  label: string;
  /** A small number or remark after the label ("44", "2 to claim"). */
  count?: string;
  /** The tab is a page of its own: a link to it. Without it the tab is a button and `onpick` is called. */
  href?: string;
  /** Something waits behind this tab: it is outlined until it is opened. */
  ready?: boolean;
  title?: string;
}

export interface TabsOpts<K extends string> {
  /** What the tabs are of, for assistive technology ("My Room", "Collection sections"). */
  label: string;
  items: readonly TabItem<K>[];
  active: K | null;
  onpick?: (id: K) => void;
  /** `line` for the parts of a page; `chips` for the sections inside one of them. */
  kind?: 'line' | 'chips';
  class?: string;
}

/**
 * A row of tabs. Tabs with an `href` are links in a `nav`, the open one marked as the current page; tabs without
 * are buttons in a tablist. Each carries `data-tab`, so the open one can be moved later with `setActiveTab`.
 */
export function tabs<K extends string>(o: TabsOpts<K>): HTMLElement {
  const links = o.items.some((t) => t.href);
  const kind = o.kind ?? 'line';
  const item = (t: TabItem<K>): HTMLElement => {
    const on = t.id === o.active;
    const cls = `tab${on ? ' active' : ''}${t.ready && !on ? ' tab-ready' : ''}`;
    const kids = [t.label, t.count ? h('span', { class: 'tab-n', text: t.count }) : null];
    if (t.href) return h('a', { class: cls, title: t.title, attrs: { href: t.href, 'data-tab': t.id, ...(on ? { 'aria-current': 'page' } : {}) } }, ...kids);
    return h('button', { class: cls, title: t.title, attrs: { type: 'button', role: 'tab', 'aria-selected': String(on), 'data-tab': t.id }, onclick: () => o.onpick?.(t.id) }, ...kids);
  };
  return h(
    links ? 'nav' : 'div',
    { class: `tabs${kind === 'chips' ? ' tabs-chips' : ''}${o.class ? ` ${o.class}` : ''}`, attrs: { 'aria-label': o.label, ...(links ? {} : { role: 'tablist' }) } },
    o.items.map(item),
  );
}

/** Moves the open tab of a drawn row, for tabs that are kept and not redrawn. */
export function setActiveTab(row: HTMLElement, id: string | null): void {
  for (const t of row.querySelectorAll<HTMLElement>('.tab')) {
    const on = t.dataset.tab === id;
    t.classList.toggle('active', on);
    if (t.getAttribute('role') === 'tab') t.setAttribute('aria-selected', String(on));
    else if (on) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
}

export interface SegOption<K extends string> {
  value: K;
  label: string;
  /** Drawn above the label: a pixel icon. */
  art?: Node;
  title?: string;
}

export interface SegmentedOpts<K extends string> {
  /** What is being chosen, for assistive technology ("Time of day"). */
  label: string;
  options: readonly SegOption<K>[];
  value: K | null;
  onpick: (value: K) => void;
  class?: string;
}

/**
 * A switch between a few values of one setting, as a radio group: Tab reaches the chosen one, the arrow keys move
 * the choice. `set` moves the mark without redrawing, for a switch that follows a store.
 */
export function segmented<K extends string>(o: SegmentedOpts<K>): { el: HTMLElement; set: (value: K | null) => void } {
  const btns = o.options.map((x) =>
    h(
      'button',
      { class: 'seg-opt', title: x.title, attrs: { type: 'button', role: 'radio', 'aria-checked': 'false', 'data-value': x.value }, onclick: () => o.onpick(x.value) },
      x.art ? h('span', { class: 'seg-art', attrs: { 'aria-hidden': 'true' } }, x.art) : null,
      h('span', { class: 'seg-name', text: x.label }),
    ),
  );
  const el = h('div', { class: `seg-ctl${o.class ? ` ${o.class}` : ''}`, attrs: { role: 'radiogroup', 'aria-label': o.label } }, btns);
  const set = (value: K | null): void => {
    const chosen = btns.some((b) => b.dataset.value === value);
    btns.forEach((b, i) => {
      const on = b.dataset.value === value;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
      // one stop for Tab: the chosen option, or the first when nothing is chosen
      b.tabIndex = on || (!chosen && i === 0) ? 0 : -1;
    });
  };
  // the arrows move along the options and choose, as in any group of radio buttons
  el.addEventListener('keydown', (e) => {
    const to = stepIndex(btns.indexOf(document.activeElement as HTMLButtonElement), btns.length, e.key);
    if (to === null) return;
    e.preventDefault();
    o.onpick(o.options[to].value);
    btns[to].focus();
  });
  set(o.value);
  return { el, set };
}
