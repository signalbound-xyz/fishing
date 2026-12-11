/**
 * The plain blocks a page is put together from: the words shown where there is nothing yet, and a remark about the
 * block under it. A card is only a class (`.card`). The look is in styles/kit.css (`.card`, `.empty`, `.notice`);
 * the catalogue is in Storybook (Kit / Panels).
 */
import { h } from './dom';

type Child = Node | string | null | undefined | false;

/** What a list says while it has nothing to show: one sentence that tells the player how it fills up. */
export const emptyNote = (text: string, cls = ''): HTMLElement => h('p', { class: `empty${cls ? ` ${cls}` : ''}`, text });

/** A remark about the block under it ("these anglers are generated"). Not an error: errors are toasts. */
export const notice = (...children: Child[]): HTMLElement => h('p', { class: 'notice small' }, ...children);
