/** A question before something that cannot be taken back (spending PEARL, for one): a modal with two buttons. */
import { button } from './button';
import { modalNote, modalRows, openModal } from './modal';

export interface ConfirmOptions {
  title: string;
  /** What will happen, row by row: a name and its value. */
  rows?: [string, string][];
  note?: string;
  /** The button that goes ahead. */
  confirm: string;
  cancel?: string;
  /** The rows hold sentences, not numbers: each value goes under its name, in the reading font. */
  wordy?: boolean;
}

/** Resolves to true only when the player presses the confirm button. */
export function confirmDialog(o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    openModal({
      title: o.title,
      class: 'confirm',
      size: o.wordy ? 'md' : 'sm',
      body: [o.rows?.length ? modalRows(o.rows, o.wordy) : null, o.note ? modalNote(o.note) : null],
      actions: (close) => [
        // "Cancel" holds the focus: a key still held from the click that opened the dialog must not confirm it
        button({ text: o.cancel ?? 'Cancel', attrs: { autofocus: '' }, onclick: close }),
        button({
          text: o.confirm,
          variant: 'primary',
          onclick: () => {
            answer = true;
            close();
          },
        }),
      ],
      onclose: () => resolve(answer),
    });
  });
}
