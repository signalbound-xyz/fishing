/**
 * What a player types into or sets: a text field, a checkbox, a slider. One builder each, so that every field has
 * the same box, the same focus ring and a name for assistive technology.
 * The look is in styles/kit.css (`.input`, `.check`, `.range`, `.field`); the catalogue is in Storybook (Kit / Fields).
 */
import { h } from './dom';

type Child = Node | string | number | null | undefined | false;

export interface TextInputOpts {
  /** The field's name for assistive technology. Give it even when a visible label stands beside the field. */
  label: string;
  value?: string;
  placeholder?: string;
  /** `search` gets the browser's clear button; `number` here means digits typed as text, right aligned. */
  kind?: 'text' | 'search' | 'number';
  size?: 'sm' | 'md' | 'lg';
  id?: string;
  disabled?: boolean;
  /** The value cannot be accepted: the box turns red and says so to a screen reader. */
  invalid?: boolean;
  class?: string;
  attrs?: Record<string, string>;
  oninput?: (value: string, e: Event) => void;
  onchange?: (value: string, e: Event) => void;
}

const INPUT_SIZE = { sm: ' input-sm', md: '', lg: ' input-lg' } as const;

export function textInput(o: TextInputOpts): HTMLInputElement {
  const kind = o.kind ?? 'text';
  const attrs: Record<string, string> = {
    type: kind === 'search' ? 'search' : 'text',
    'aria-label': o.label,
    autocomplete: 'off',
    ...(kind === 'number' ? { inputmode: 'decimal' } : {}),
    ...(o.placeholder !== undefined ? { placeholder: o.placeholder } : {}),
    ...(o.value !== undefined ? { value: o.value } : {}),
    ...(o.id ? { id: o.id } : {}),
    ...(o.invalid ? { 'aria-invalid': 'true' } : {}),
    ...o.attrs,
  };
  const el = h('input', {
    class: `input${kind === 'number' ? ' input-num' : ''}${INPUT_SIZE[o.size ?? 'md']}${o.class ? ` ${o.class}` : ''}`,
    disabled: o.disabled,
    attrs,
    oninput: o.oninput ? (e) => o.oninput!((e.target as HTMLInputElement).value, e) : undefined,
    onchange: o.onchange ? (e) => o.onchange!((e.target as HTMLInputElement).value, e) : undefined,
  });
  return el;
}

export interface FieldOpts {
  /** The visible name above the control. */
  label: string;
  /** A line under the control: what to type, or what is wrong with it. */
  hint?: string;
  error?: string;
  class?: string;
}

/** A control under its visible name, with a hint or an error below it. */
export function field(o: FieldOpts, ...control: Child[]): HTMLElement {
  return h(
    'div',
    { class: `field${o.class ? ` ${o.class}` : ''}` },
    h('span', { class: 'field-label', text: o.label }),
    ...control,
    o.error ? h('span', { class: 'field-hint field-error', text: o.error, attrs: { role: 'alert' } }) : o.hint ? h('span', { class: 'field-hint', text: o.hint }) : null,
  );
}

export interface CheckboxOpts {
  label: string;
  checked?: boolean;
  disabled?: boolean;
  /** A short remark after the label ("off by default"). */
  hint?: string;
  title?: string;
  id?: string;
  class?: string;
  onchange?: (checked: boolean) => void;
}

/** A checkbox with its label. `input` is the native control: read and set `checked` on it. */
export function checkbox(o: CheckboxOpts): { el: HTMLLabelElement; input: HTMLInputElement } {
  const input = h('input', { disabled: o.disabled, attrs: { type: 'checkbox', ...(o.id ? { id: o.id } : {}) } });
  input.checked = !!o.checked;
  if (o.onchange) input.addEventListener('change', () => o.onchange!(input.checked));
  const el = h(
    'label',
    { class: `check${o.class ? ` ${o.class}` : ''}`, title: o.title },
    input,
    h('span', { class: 'check-box', attrs: { 'aria-hidden': 'true' } }),
    h('span', { class: 'check-label', text: o.label }),
    o.hint ? h('span', { class: 'check-hint', text: o.hint }) : null,
  );
  return { el, input };
}

export interface SliderOpts {
  label: string;
  min: number;
  max: number;
  step?: number;
  value?: number;
  id?: string;
  disabled?: boolean;
  class?: string;
  /** While the thumb moves. */
  oninput?: (value: number) => void;
  /** When the thumb is let go. */
  onchange?: (value: number) => void;
}

export function slider(o: SliderOpts): HTMLInputElement {
  const el = h('input', {
    class: `range${o.class ? ` ${o.class}` : ''}`,
    disabled: o.disabled,
    attrs: { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step ?? 1), 'aria-label': o.label, ...(o.id ? { id: o.id } : {}) },
  });
  if (o.value !== undefined) el.value = String(o.value);
  if (o.oninput) el.addEventListener('input', () => o.oninput!(Number(el.value)));
  if (o.onchange) el.addEventListener('change', () => o.onchange!(Number(el.value)));
  return el;
}
