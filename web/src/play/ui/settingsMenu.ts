/**
 * Settings: the time of day and the sound, behind one gear in the header and on the front page. Beside the gear
 * stays the one sound control that is always in sight, a speaker that mutes and unmutes.
 *
 * Nothing is kept here: the time of day is daytime.ts, the sound is audio/settings.ts, one preference each for
 * the whole site, so the front page and the game show and change the same thing. The panel is one element on the
 * page (ui/popover.ts) and is painted in place when a setting changes: a redraw of the header does not touch it.
 */
import { audio, soundSettings } from '../../audio';
import { silent } from '../../audio/settings';
import { TIME_SETTINGS, onTimeChange, setTimeSetting, timeOfDay, timeSetting, type TimeSetting } from '../../daytime';
import { emit } from '../../store';
import { h, icon, setTip } from '../../ui/dom';
import { definePop, onPopChange, popButton, popSig } from '../../ui/popover';
import { stepIndex } from '../../ui/popoverRules';

const listeners = new Set<() => void>();
/** Called when the buttons have to be drawn again: a setting changed, or the panel opened or closed. */
export function onUtilChange(f: () => void): void {
  listeners.add(f);
}

/** What the gear and the speaker show, for a view that redraws only on change. */
export const utilSig = (): string => {
  const s = soundSettings.get();
  return `${silent(s)}:${s.volume}:${popSig()}`;
};

// ------------------------------------------------------------------ the panel

let built = false;
let timeBtns: { id: TimeSetting; el: HTMLButtonElement; art: HTMLElement }[] = [];
let muteBtn: HTMLButtonElement;
let muteArt: HTMLElement;
let muteText: HTMLElement;
let slider: HTMLInputElement;
let valueEl: HTMLElement;
let ambienceBox: HTMLInputElement;
let panel: HTMLElement | null = null;

function paint(): void {
  if (!built || !panel) return;
  const chosen = timeSetting();
  for (const b of timeBtns) {
    const on = b.id === chosen;
    b.el.classList.toggle('active', on);
    b.el.setAttribute('aria-checked', String(on));
    // only the chosen one is a stop for Tab: the arrows walk the rest
    b.el.tabIndex = on ? 0 : -1;
    // "Auto" wears the light the clock gives it right now
    if (b.id === 'auto') b.art.replaceChildren(icon(timeOfDay()));
  }
  const s = soundSettings.get();
  const off = silent(s);
  const pct = Math.round(s.volume * 100);
  muteBtn.setAttribute('aria-pressed', String(off));
  muteBtn.classList.toggle('off', off);
  muteArt.replaceChildren(icon(off ? 'volume-x' : 'volume-2'));
  muteText.textContent = off ? 'Sound is off' : 'Sound is on';
  // a slider being dragged is left alone: it already says what the hand says
  if (document.activeElement !== slider || Number(slider.value) !== pct) slider.value = String(pct);
  slider.setAttribute('aria-valuetext', s.muted ? `${pct}%, muted` : `${pct}%`);
  valueEl.textContent = s.muted ? 'Off' : `${pct}%`;
  ambienceBox.checked = s.ambience;
  panel.classList.toggle('muted-now', off);
}

function build(el: HTMLElement): void {
  panel = el;
  timeBtns = TIME_SETTINGS.map((t) => {
    const art = h('span', { class: 'set-time-art', attrs: { 'aria-hidden': 'true' } }, t.id === 'auto' ? icon(timeOfDay()) : icon(t.id));
    const btn = h('button', { class: 'set-time', attrs: { type: 'button', role: 'radio', 'aria-checked': 'false', 'data-time': t.id }, onclick: () => setTimeSetting(t.id) }, art, h('span', { class: 'set-time-name', text: t.label }));
    setTip(btn, t.hint);
    return { id: t.id, el: btn, art };
  });
  const times = h('div', { class: 'set-times', attrs: { role: 'radiogroup', 'aria-label': 'Time of day' } }, ...timeBtns.map((b) => b.el));
  // the arrows move along the five and choose, as in any group of radio buttons
  times.addEventListener('keydown', (e) => {
    const to = stepIndex(timeBtns.findIndex((b) => b.el === document.activeElement), timeBtns.length, e.key);
    if (to === null) return;
    e.preventDefault();
    setTimeSetting(timeBtns[to].id);
    timeBtns[to].el.focus();
  });

  muteArt = h('span', { class: 'set-mute-art', attrs: { 'aria-hidden': 'true' } });
  muteText = h('span', { class: 'set-mute-text' });
  muteBtn = h(
    'button',
    {
      class: 'set-mute',
      attrs: { type: 'button', 'aria-label': 'Mute sound', 'aria-pressed': 'false' },
      onclick: () => {
        soundSettings.toggleMuted();
        // turned on: a drop of water says so, at the volume it is set to
        if (!silent(soundSettings.get())) void audio.play('splash');
      },
    },
    muteArt,
    muteText,
  );
  slider = h('input', { class: 'sound-range', attrs: { type: 'range', min: '0', max: '100', step: '5', 'aria-label': 'Volume' } });
  valueEl = h('output', { class: 'sound-value' });
  ambienceBox = h('input', { attrs: { type: 'checkbox' } });
  slider.addEventListener('input', () => soundSettings.setVolume(Number(slider.value) / 100));
  // the level is heard when the slider is let go
  slider.addEventListener('change', () => void audio.play('splash'));
  ambienceBox.addEventListener('change', () => soundSettings.setAmbience(ambienceBox.checked));

  el.replaceChildren(
    h('div', { class: 'pop-title', text: 'Settings' }),
    h('div', { class: 'set-group' }, h('div', { class: 'set-k', text: 'Time of day' }), times),
    h(
      'div',
      { class: 'set-group' },
      h('div', { class: 'set-k', text: 'Sound' }),
      muteBtn,
      h('label', { class: 'sound-row' }, h('span', { class: 'sound-k', text: 'Volume' }), slider, valueEl),
      h(
        'label',
        { class: 'sound-row sound-amb', title: 'Quiet water and a bird now and then while you are at the pond. Off unless you turn it on.' },
        ambienceBox,
        h('span', { class: 'sound-k', text: 'Water & nature ambience' }),
      ),
    ),
  );
  built = true;
}

definePop({
  id: 'settings',
  label: 'Settings',
  role: 'dialog',
  fill(el) {
    if (!built) build(el);
    paint();
  },
  first: () => timeBtns.find((b) => b.id === timeSetting())?.el ?? null,
});

function changed(): void {
  paint();
  emit();
  listeners.forEach((f) => f());
}
soundSettings.subscribe(changed);
onTimeChange(changed);
onPopChange(() => listeners.forEach((f) => f()));

// ------------------------------------------------------------------ the buttons

/** The gear: opens Settings under itself. `place` tells the header's from the front page's. */
export function settingsButton(place: string): HTMLElement {
  return popButton('settings', place, { class: 'util-btn util-settings', label: 'Settings', title: 'Settings: time of day and sound' }, icon('gear'));
}

/**
 * The speaker: one press mutes or unmutes, and the volume it was at is kept. The keyboard stays on it across the
 * redraw its own press causes.
 */
export function quickMute(place: string): HTMLElement {
  const s = soundSettings.get();
  const off = silent(s);
  const pct = Math.round(s.volume * 100);
  return h(
    'button',
    {
      class: off ? 'util-btn util-mute off' : 'util-btn util-mute',
      title: off ? 'Sound is off: turn it on' : `Sound is on (${pct}%): mute`,
      attrs: { type: 'button', 'aria-label': 'Mute sound', 'aria-pressed': String(off), 'data-util': `mute:${place}` },
      onclick: () => {
        soundSettings.toggleMuted();
        if (!silent(soundSettings.get())) void audio.play('splash');
        queueMicrotask(() => document.querySelector<HTMLElement>(`[data-util="mute:${place}"]`)?.focus({ preventScroll: true }));
      },
    },
    icon(off ? 'volume-x' : 'volume-2'),
  );
}
