import type { Meta, StoryObj } from '@storybook/html-vite';
import { code, onCard, page, part, row } from '../../.storybook/blocks';
import { badge } from './badge';
import { button } from './button';
import { confirmDialog } from './confirm';
import { toast } from './toast';
import { modalNote, modalRows, openModal } from './modal';

const meta: Meta = { title: 'Kit/Modal' };
export default meta;
type Story = StoryObj;

export const Modal: Story = {
  render: () => {
    const said = code('answer: none yet');
    const ask = async (wordy: boolean): Promise<void> => {
      const yes = await confirmDialog(
        wordy
          ? { title: 'Publish your Trophy Room?', wordy: true, rows: [['What changes', 'Everyone who opens your link sees the 6 trophies you have chosen.'], ['What it costs', 'One transaction; no PEARL.']], confirm: 'Publish' }
          : { title: 'Buy Carbon Rod?', rows: [['Price', '2,400 PEARL'], ['You have', '3,150 PEARL'], ['Left after', '750 PEARL']], note: 'A purchase cannot be taken back.', confirm: 'Buy' },
      );
      said.textContent = `answer: ${yes ? 'confirmed' : 'cancelled'}`;
    };
    const details = (): void => {
      openModal({
        title: 'Northern Pike',
        size: 'md',
        body: [modalRows([['Weight', '4.82 kg'], ['Rarity', badge('Rare', { tone: 'r2' })], ['Water', 'River'], ['Caught', '3 days ago']]), modalNote('Saved fish stay in your Trophy Room.')],
        actions: (close) => [button({ text: 'Close', onclick: close }), button({ text: 'Show in room', variant: 'primary', onclick: () => { close(); toast('Shown in your room', 'ok'); } })],
      });
    };
    return page(
      part('A question', 'confirmDialog(): before something that cannot be taken back. Cancel holds the focus; Escape and a click around the box cancel. It resolves to true only on the confirm button.', onCard(row(button({ text: 'Ask to buy', onclick: () => void ask(false) }), button({ text: 'Ask in sentences', onclick: () => void ask(true) }), said))),
      part('The details of one thing', 'openModal() with size "md": a title, rows of name and value, a note, and buttons. The last button is the main action.', onCard(row(button({ text: 'Open a trophy', onclick: details })))),
    );
  },
};
