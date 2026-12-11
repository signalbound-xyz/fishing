/**
 * The button every page uses. One builder, so that a button looks and behaves the same wherever it stands: the
 * same sizes and colours, the same way of saying "this is on its way" and the same attributes for a screen reader.
 * The look is in styles/kit.css (`.btn`); the catalogue is in Storybook (Kit / Button).
 */
import { h, setTip } from './dom';

type Child = Node | string | number | null | undefined | false;

/**
 * `primary` is the one action a block is about, `gold` the same for a prize (Season Hunt), `danger` something
 * that takes away, `ghost` an action that must not draw the eye.
 */
export type ButtonVariant = 'default' | 'primary' | 'gold' | 'ghost' | 'danger';
/** `sm` for rows, lists and toolbars; `lg` for the one action of a page (Cast). */
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonOpts {
  text?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * The action is on its way (a transaction): the button keeps its place, shows a turning square, cannot be
   * pressed again and tells assistive technology it is busy. Say what is happening in `text` ("Buying…").
   */
  busy?: boolean;
  disabled?: boolean;
  /** For a button that is a switch: whether it is on. */
  pressed?: boolean;
  /** A hint shown on hover and focus (ui/tooltip.ts). */
  title?: string;
  /** Classes of the place the button stands in (layout only: the look comes from `variant` and `size`). */
  class?: string;
  id?: string;
  attrs?: Record<string, string>;
  onclick?: (e: MouseEvent) => void;
}

const VARIANT: Record<ButtonVariant, string> = { default: '', primary: ' btn-primary', gold: ' btn-gold', ghost: ' btn-ghost', danger: ' btn-danger' };
const SIZE: Record<ButtonSize, string> = { sm: ' btn-sm', md: '', lg: ' btn-lg' };

/** The classes of a button of this kind: for the few places that draw a link as a button (`linkButton`). */
export function buttonClass(o: Pick<ButtonOpts, 'variant' | 'size' | 'busy' | 'class'>, withIcon = false): string {
  return `btn${VARIANT[o.variant ?? 'default']}${SIZE[o.size ?? 'md']}${withIcon ? ' btn-icon' : ''}${o.busy ? ' busy' : ''}${o.class ? ` ${o.class}` : ''}`;
}

/** A button. Children come before the text: an icon, for one. */
export function button(o: ButtonOpts, ...children: (Child | Child[])[]): HTMLButtonElement {
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  const attrs: Record<string, string> = { type: 'button', ...o.attrs };
  if (o.id) attrs.id = o.id;
  if (o.pressed !== undefined) attrs['aria-pressed'] = String(o.pressed);
  if (o.busy) attrs['aria-busy'] = 'true';
  const el = h('button', { class: buttonClass(o, kids.some((k) => k instanceof Node)), disabled: !!o.disabled || !!o.busy, attrs, onclick: o.onclick }, ...kids, o.text ?? null);
  // after the children, so that the hint knows whether the button has a name of its own
  if (o.title) setTip(el, o.title);
  return el;
}

/**
 * Turns a drawn button to "on its way" and back, for a button that is kept and updated in place rather than
 * redrawn. It does not touch `disabled` when the wait ends: whether the action is allowed is the caller's to say.
 */
export function setBusy(el: HTMLButtonElement, busy: boolean): void {
  el.classList.toggle('busy', busy);
  if (busy) {
    el.setAttribute('aria-busy', 'true');
    el.disabled = true;
  } else el.removeAttribute('aria-busy');
}

export interface LinkButtonOpts extends Pick<ButtonOpts, 'text' | 'variant' | 'size' | 'title' | 'class' | 'attrs'> {
  href: string;
  /** Opens in a new tab, without handing the opener to the page (a block explorer, X). */
  external?: boolean;
}

/** A link drawn as a button: for going somewhere, where a `button` is for doing something. */
export function linkButton(o: LinkButtonOpts, ...children: (Child | Child[])[]): HTMLAnchorElement {
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  const attrs: Record<string, string> = { href: o.href, ...(o.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...o.attrs };
  const el = h('a', { class: buttonClass(o, kids.some((k) => k instanceof Node)), attrs }, ...kids, o.text ?? null);
  if (o.title) setTip(el, o.title);
  return el;
}

export interface TextButtonOpts {
  text: string;
  onclick: (e: MouseEvent) => void;
  /** For a button that opens and closes a part of the page: whether it is open now. */
  expanded?: boolean;
  /** The id of the part it opens. */
  controls?: string;
  /** It stands inside a sentence: it takes the size of the words around it. */
  inline?: boolean;
  id?: string;
  title?: string;
  class?: string;
}

/** An action small enough to read as a link: "Skip tips", "How scores are counted". */
export function textButton(o: TextButtonOpts): HTMLButtonElement {
  const attrs: Record<string, string> = { type: 'button', ...(o.id ? { id: o.id } : {}), ...(o.expanded !== undefined ? { 'aria-expanded': String(o.expanded) } : {}), ...(o.controls ? { 'aria-controls': o.controls } : {}) };
  return h('button', { class: `link${o.inline ? ' link-inline' : ''}${o.class ? ` ${o.class}` : ''}`, text: o.text, title: o.title, attrs, onclick: o.onclick });
}

export interface TextLinkOpts {
  href: string;
  text: string;
  /** It stands inside a sentence: it takes the size of the words around it. */
  inline?: boolean;
  /** Opens in a new tab, without handing the opener to the page (a block explorer). */
  external?: boolean;
  id?: string;
  title?: string;
  class?: string;
}

/** A link in running text or beside a heading: "Tackle shop →". The same look as `textButton`, for going somewhere. */
export function textLink(o: TextLinkOpts): HTMLAnchorElement {
  const attrs: Record<string, string> = { href: o.href, ...(o.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}), ...(o.id ? { id: o.id } : {}) };
  return h('a', { class: `link${o.inline ? ' link-inline' : ''}${o.class ? ` ${o.class}` : ''}`, text: o.text, title: o.title, attrs });
}
