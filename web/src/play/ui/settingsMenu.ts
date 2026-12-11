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
import { h, icon } from '../../ui/dom';
import { checkbox, slider as rangeSlider } from '../../ui/field';
import { definePop, onPopChange, popButton, popSig } from '../../ui/popover';
import { segmented } from '../../ui/tabs';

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
let times: { el: HTMLElement; set: (value: TimeSetting | null) => void };
/** "Auto" wears the light the clock gives it right now. */
let autoArt: HTMLElement;
let muteBtn: HTMLButtonElement;
let muteArt: HTMLElement;
let muteText: HTMLElement;
let slider: HTMLInputElement;
let valueEl: HTMLElement;
let ambienceBox: HTMLInputElement;
let panel: HTMLElement | null = null;

function paint(): void {
  if (!built || !panel) return;
  times.set(timeSetting());
  autoArt.replaceChildren(icon(timeOfDay()));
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
  autoArt = h('span', { class: 'set-auto-art' }, icon(timeOfDay()));
  times = segmented({
    label: 'Time of day',
    options: TIME_SETTINGS.map((t) => ({ value: t.id, label: t.label, title: t.hint, art: t.id === 'auto' ? autoArt : icon(t.id) })),
    value: timeSetting(),
    onpick: setTimeSetting,
    class: 'set-times',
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
  // the level is heard when the slider is let go
  slider = rangeSlider({ label: 'Volume', min: 0, max: 100, step: 5, oninput: (v) => soundSettings.setVolume(v / 100), onchange: () => void audio.play('splash') });
  valueEl = h('output', { class: 'sound-value' });
  const ambience = checkbox({
    label: 'Water & nature ambience',
    title: 'Quiet water and a bird now and then while you are at the pond. Off unless you turn it on.',
    class: 'sound-amb',
    onchange: (on) => soundSettings.setAmbience(on),
  });
  ambienceBox = ambience.input;

  el.replaceChildren(
    h('div', { class: 'pop-title', text: 'Settings' }),
    h('div', { class: 'set-group' }, h('div', { class: 'set-k', text: 'Time of day' }), times.el),
    h(
      'div',
      { class: 'set-group' },
      h('div', { class: 'set-k', text: 'Sound' }),
      muteBtn,
      h('label', { class: 'sound-row' }, h('span', { class: 'sound-k', text: 'Volume' }), slider, valueEl),
      ambience.el,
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
  first: () => times.el.querySelector<HTMLElement>('.seg-opt.active'),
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
