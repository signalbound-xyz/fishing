/**
 * The sound control: a speaker that mutes and unmutes, and beside it a small button that opens the volume. One
 * control, in the game's header and on the landing page, next to the time-of-day switch; one setting behind both
 * (audio/settings.ts), so every copy on the page shows the same thing.
 *
 * The buttons are redrawn with the header like everything in it. The volume panel is not: it is one element on
 * the page, placed under whichever control opened it, so a redraw of the header never takes a slider out of the
 * player's hand.
 */
import { audio, soundSettings } from '../../audio';
import { silent } from '../../audio/settings';
import { emit } from '../../store';
import { h, icon } from '../../ui/dom';

/** Which control has the volume panel open (`header`, `landing`), if any. */
let openAt: string | null = null;
let pop: HTMLElement | null = null;
let slider: HTMLInputElement;
let valueEl: HTMLElement;
let ambienceBox: HTMLInputElement;
const listeners = new Set<() => void>();

/** Called when a control has to be drawn again: the setting changed, or the panel opened or closed. */
export function onSoundControl(f: () => void): void {
  listeners.add(f);
}

/** What the buttons show, for a view that redraws only on change. */
export const soundSig = (): string => `${silent(soundSettings.get())}:${openAt ?? ''}`;

const anchorOf = (place: string, part = ''): HTMLElement | null => document.querySelector<HTMLElement>(`[data-sound-place="${place}"] ${part}`);
/**
 * A press redraws the button that was pressed (the header is drawn again a moment later, store.ts): the keyboard's
 * place is put back on the new one, once it is there.
 */
const refocus = (place: string, part: string): void => queueMicrotask(() => anchorOf(place, part)?.focus());

function paint(): void {
  if (!pop) return;
  const s = soundSettings.get();
  const pct = Math.round(s.volume * 100);
  // a slider being dragged is left alone: it already says what the hand says
  if (document.activeElement !== slider || Number(slider.value) !== pct) slider.value = String(pct);
  slider.setAttribute('aria-valuetext', s.muted ? `${pct}%, muted` : `${pct}%`);
  valueEl.textContent = s.muted ? 'Off' : `${pct}%`;
  ambienceBox.checked = s.ambience;
  pop.classList.toggle('muted-now', silent(s));
}

/** Under the control that opened it, inside the window. */
function place(): void {
  if (!pop || !openAt) return;
  const anchor = anchorOf(openAt);
  if (!anchor || anchor.offsetParent === null) return close();
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.top = `${Math.round(r.bottom + 6)}px`;
  pop.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)))}px`;
}

function changed(): void {
  paint();
  emit();
  listeners.forEach((f) => f());
  place();
}

function close(back = false): void {
  if (!openAt) return;
  const at = openAt;
  openAt = null;
  pop?.classList.add('hidden');
  changed();
  if (back) refocus(at, '.sound-more');
}

function build(): HTMLElement {
  slider = h('input', { class: 'sound-range', attrs: { type: 'range', min: '0', max: '100', step: '5', 'aria-label': 'Volume' } });
  valueEl = h('output', { class: 'sound-value' });
  ambienceBox = h('input', { attrs: { type: 'checkbox', 'aria-label': 'Ambience: water and birds at the pond' } });
  const el = h(
    'div',
    { class: 'sound-pop hidden', attrs: { role: 'dialog', 'aria-label': 'Sound' } },
    h('label', { class: 'sound-row' }, h('span', { class: 'sound-k', text: 'Volume' }), slider, valueEl),
    h('label', { class: 'sound-row sound-amb', title: 'Quiet water and a bird now and then while you are at the pond. Off unless you turn it on.' }, ambienceBox, h('span', { class: 'sound-k', text: 'Ambience' }), h('span', { class: 'sound-hint', text: 'water and birds' })),
  );
  slider.addEventListener('input', () => soundSettings.setVolume(Number(slider.value) / 100));
  // the level is heard when the slider is let go
  slider.addEventListener('change', () => void audio.play('splash'));
  ambienceBox.addEventListener('change', () => soundSettings.setAmbience(ambienceBox.checked));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close(true);
    }
  });
  // a press anywhere else puts it away; the buttons that own it answer for themselves
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target as Element | null;
      if (openAt && t && !el.contains(t) && !t.closest?.('.sound-switch')) close();
    },
    true,
  );
  // tabbing out of it puts it away too
  el.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Element | null;
    if (openAt && to && !el.contains(to) && !to.closest?.('.sound-switch')) close();
  });
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, { passive: true });
  window.addEventListener('hashchange', () => close());
  document.body.append(el);
  return el;
}

function toggle(at: string): void {
  if (openAt === at) return close(true);
  pop ??= build();
  openAt = at;
  pop.classList.remove('hidden');
  changed();
  slider.focus();
}

soundSettings.subscribe(changed);

export function soundControl(at: string): HTMLElement {
  const s = soundSettings.get();
  const off = silent(s);
  const pct = Math.round(s.volume * 100);
  return h(
    'div',
    { class: 'time-switch sound-switch', attrs: { role: 'group', 'aria-label': 'Sound', 'data-sound-place': at } },
    h(
      'button',
      {
        class: off ? 'time-btn sound-btn off' : 'time-btn sound-btn',
        title: off ? 'Sound is off: turn it on' : `Sound is on (${pct}%): mute`,
        attrs: { type: 'button', 'aria-label': 'Mute sound', 'aria-pressed': String(off) },
        onclick: () => {
          soundSettings.toggleMuted();
          // turned on: a drop of water says so, at the volume it is set to
          if (!silent(soundSettings.get())) audio.play('splash');
          refocus(at, '.sound-btn');
        },
      },
      icon(off ? 'volume-x' : 'volume-2'),
    ),
    h(
      'button',
      {
        class: openAt === at ? 'time-btn sound-more active' : 'time-btn sound-more',
        // no hint over the open panel: it would cover the slider it names
        title: openAt === at ? undefined : 'Volume',
        attrs: { type: 'button', 'aria-label': 'Volume', 'aria-haspopup': 'dialog', 'aria-expanded': String(openAt === at) },
        onclick: () => toggle(at),
      },
      icon('caret'),
    ),
  );
}
