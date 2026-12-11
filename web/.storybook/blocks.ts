/** What the catalogue's pages are laid out with. Stories only: the game does not import this. */
import { h } from '../src/ui/dom';

type Child = Node | string | null | undefined | false;

/** The page of one story: its parts one under another. */
export const page = (...parts: Child[]): HTMLElement => h('div', { class: 'sb-stack' }, ...parts);

/** A part with a caption: "Sizes", "On its way". `say` is a sentence on when to use what is shown. */
export const part = (caption: string, say: string | null, ...children: (Child | Child[])[]): HTMLElement =>
  h('section', { class: 'sb-part' }, h('h3', { class: 'sb-cap', text: caption }), say ? h('p', { class: 'sb-say', text: say }) : null, ...children);

/** Things side by side. */
export const row = (...children: (Child | Child[])[]): HTMLElement => h('div', { class: 'sb-row' }, ...children);

/** Things one under another, each as wide as it is. */
export const col = (...children: (Child | Child[])[]): HTMLElement => h('div', { class: 'sb-col' }, ...children);

/** A card to stand things on: most controls of the game stand on one. */
export const onCard = (...children: (Child | Child[])[]): HTMLElement => h('div', { class: 'card sb-panel' }, ...children);

/** A line of code. */
export const code = (text: string): HTMLElement => h('code', { class: 'sb-code', text });
