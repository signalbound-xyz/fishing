import type { StorybookConfig } from '@storybook/html-vite';

/**
 * The catalogue of the interface kit (src/ui, src/styles/kit.css): `pnpm storybook`.
 * It is a tool for whoever works on the game; nothing of it is in the game's build.
 */
const config: StorybookConfig = {
  framework: '@storybook/html-vite',
  stories: ['../src/**/*.stories.ts'],
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  // vite.config.ts names the game's page as the place to look for dependencies; the catalogue has its own entries
  viteFinal: (c) => ({ ...c, optimizeDeps: { ...c.optimizeDeps, entries: [c.optimizeDeps?.entries ?? []].flat().filter((e) => e !== 'index.html') } }),
};

export default config;
