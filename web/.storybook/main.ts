import type { StorybookConfig } from '@storybook/html-vite';

/**
 * The catalogue of the interface: the kit (src/ui, src/styles/kit.css) and the game's own blocks and pages
 * (src/play/ui, src/tackle). `pnpm storybook`.
 * It is a tool for whoever works on the game; nothing of it is in the game's build.
 */
/** What the game is told in the catalogue, in place of its own env files. No secrets belong here. */
const CATALOGUE_ENV = {
  // the game runs in the browser on a made-up save: no contracts, no transactions, no sign-in
  VITE_GAME_MODE: 'local',
  // the Season Hunt page shows made-up seasons (src/play/hunt.ts)
  VITE_HUNT_DEMO: '1',
  // nothing the catalogue shows is recorded as play
  VITE_TELEMETRY: 'off',
};

const config: StorybookConfig = {
  framework: '@storybook/html-vite',
  stories: ['../src/**/*.stories.ts'],
  // the game's sounds and pictures (public/), so that a block that plays or shows one finds it
  staticDirs: ['../public'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: (c) => {
    // The catalogue has an environment of its own (CATALOGUE_ENV above): the local game, with no sign-in and no
    // contracts. Storybook reads the project's env files on its way up (.env.local, with the Fluent Connect ids)
    // and hands every VITE_ value to the pages. None of that belongs in a catalogue, least of all in a built one:
    // what it read is taken back here, before Vite looks at the environment, and Vite reads no env file at all.
    for (const k of Object.keys(process.env)) if (k.startsWith('VITE_')) delete process.env[k];
    const define = Object.fromEntries(Object.entries(c.define ?? {}).filter(([k]) => !k.startsWith('import.meta.env.VITE_')));
    for (const [k, v] of Object.entries(CATALOGUE_ENV)) define[`import.meta.env.${k}`] = JSON.stringify(v);
    return {
      ...c,
      define,
      envDir: false,
      // Storybook replaces the `server` block of vite.config.ts with its own: the way files are watched is said again
      server: { ...c.server, watch: { usePolling: true, interval: 300, ignored: ['**/storybook-static/**'] } },
      // vite.config.ts names the game's page as the place to look for dependencies; the catalogue has its own entries
      optimizeDeps: { ...c.optimizeDeps, entries: [c.optimizeDeps?.entries ?? []].flat().filter((e) => e !== 'index.html') },
    };
  },
};

export default config;
