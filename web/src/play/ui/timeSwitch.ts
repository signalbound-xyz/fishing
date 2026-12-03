/**
 * The time-of-day switch: morning, day, evening or night for the scene and the whole interface; "Auto" follows the
 * player's clock. One control, in the game's header and on the landing page. Pure presentation (daytime.ts).
 */
import { TIME_SETTINGS, setTimeSetting, timeOfDay, timeSetting, type TimeSetting } from '../../daytime';
import { h, icon } from '../../ui/dom';

export function timeSwitch(): HTMLElement {
  const chosen = timeSetting();
  const button = (id: TimeSetting, label: string, hint: string): HTMLElement =>
    h(
      'button',
      {
        class: chosen === id ? 'time-btn active' : 'time-btn',
        title: id === 'auto' ? `${hint} (now: ${timeOfDay()})` : hint,
        attrs: { type: 'button', 'aria-label': label, 'aria-pressed': String(chosen === id) },
        onclick: () => setTimeSetting(id),
      },
      id === 'auto' ? h('span', { class: 'time-auto', text: 'Auto' }) : icon(id),
    );
  return h('div', { class: 'time-switch', attrs: { role: 'group', 'aria-label': 'Time of day' } }, ...TIME_SETTINGS.map((t) => button(t.id, t.label, t.hint)));
}
