/**
 * A box over the page that must be answered or closed before anything else: a question, the details of one thing.
 * A native modal dialog: the browser keeps the focus inside it, closes it on Escape and puts the page behind it
 * out of reach. Every such box in the game is opened here, so they share one frame, one way of closing and one
 * place for their buttons. The look is in styles/kit.css (`.modal`); the catalogue is in Storybook (Kit / Modal).
 */
import { h } from './dom';

type Child = Node | string | number | null | undefined | false;

export interface ModalOpts {
  /** The heading of the box. Without one, give `label`. */
  title?: string;
  /** The box's name for assistive technology, when it differs from the title or there is no title. */
  label?: string;
  body?: (Child | Child[])[];
  /** The buttons at the bottom, given the function that closes the box. The last one is the main action. */
  actions?: (close: () => void) => Child[];
  /** `sm` for a question, `md` for the details of one thing. */
  size?: 'sm' | 'md';
  class?: string;
  /** Called once, when the box has closed: by a button, by Escape or by a click on the page around it. */
  onclose?: () => void;
}

export interface Modal {
  el: HTMLDialogElement;
  close: () => void;
}

export function openModal(o: ModalOpts): Modal {
  const dialog: HTMLDialogElement = h('dialog', { class: `modal${o.size === 'md' ? ' modal-md' : ''}${o.class ? ` ${o.class}` : ''}`, attrs: { 'aria-label': o.label ?? o.title ?? '' } });
  const close = (): void => dialog.close();
  dialog.append(...[o.title ? h('div', { class: 'modal-title', text: o.title }) : null, ...(o.body ?? []).flat(), o.actions ? h('div', { class: 'modal-actions' }, ...o.actions(close)) : null].filter((c): c is Node => c instanceof Node));
  // a press on the dimmed page around the box closes it; a press that began inside and slid out does not
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (!inside) close();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    o.onclose?.();
  });
  document.body.append(dialog);
  dialog.showModal();
  return { el: dialog, close };
}

/** Rows of a name and its value, for the body of a modal: what a question is about, the facts of one thing. */
export function modalRows(rows: readonly (readonly [string, Child])[], wordy = false): HTMLElement {
  return h('dl', { class: `modal-rows${wordy ? ' modal-rows-wordy' : ''}` }, ...rows.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', null, v))));
}

/** A paragraph of small print in the body of a modal. */
export const modalNote = (text: string): HTMLElement => h('p', { class: 'modal-note', text });
