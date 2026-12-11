import type { Preview } from '@storybook/html-vite';
// the same sheets, in the same order, as the game (src/main.ts)
import '@fontsource/silkscreen/400.css';
import '@fontsource/silkscreen/700.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '../src/styles/tokens.css';
import '../src/styles/kit.css';
import '../src/style.css';
import '../src/styles/stats.css';
import '../src/styles/hunt.css';
import '../src/styles/landing.css';
import '../src/styles/collection.css';
import '../src/styles/room.css';
import '../src/styles/myroom.css';
import '../src/styles/header.css';
import '../src/styles/onboarding.css';
import '../src/styles/responsive.css';
import './preview.css';
import { onTimeChange, setTimeSetting, type TimeOfDay } from '../src/daytime';
import { emit } from '../src/store';
import { initTooltips } from '../src/ui/tooltip';

// hints on hover and focus, as in the game
initTooltips();
// the light changed: whatever is drawn by the game's state is drawn again (the water, the pages), as in src/main.ts
onTimeChange(emit);

const preview: Preview = {
  parameters: {
    layout: 'padded',
    // the page's colour is the theme's (`--bg`): the time of day in the toolbar changes it
    backgrounds: { disable: true },
    controls: { expanded: true },
    options: {
      storySort: {
        order: [
          'Kit',
          ['Overview', 'Colours', 'Type', 'Button', 'Badge', 'Fields', 'Tabs', 'Segmented', 'Dropdown', 'Fold', 'Modal', 'Toast', 'Hint', 'Panels', 'Skeleton', 'Icons'],
          'Game',
          ['Pond', 'Pond panels', 'Pages', 'Season Hunt', 'Header', 'Parts'],
        ],
      },
    },
  },
  globalTypes: {
    time: {
      description: 'Time of day: the theme of the whole interface',
      toolbar: {
        title: 'Time of day',
        icon: 'sun',
        dynamicTitle: true,
        items: [
          { value: 'night', title: 'Night' },
          { value: 'evening', title: 'Evening' },
          { value: 'morning', title: 'Morning' },
          { value: 'day', title: 'Day' },
        ],
      },
    },
  },
  initialGlobals: { time: 'night' },
  decorators: [
    (story, context) => {
      // through the game's own switch (src/daytime.ts), so that the water follows the toolbar as well as the theme
      setTimeSetting(String(context.globals.time ?? 'night') as TimeOfDay);
      return story();
    },
  ],
};

export default preview;
