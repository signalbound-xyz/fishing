import { defineConfig } from 'vite';

// The game's functions (the daily reward verifier, the Trophy Room service; DAILY_REWARDS.md, TROPHY_ROOM.md) are
// serverless functions in production. In development they are `pnpm api:dev` on its own port, reached through this
// proxy when DAILY_REWARD_PROXY names it.
const verifier = process.env.DAILY_REWARD_PROXY;

export default defineConfig({
  // Relative asset paths: the same build works at a domain root and under a sub-path (GitHub Pages).
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    // Native file events are not delivered for this folder on macOS (Desktop is a protected location),
    // so without polling the dev server keeps serving stale modules after edits.
    // A built Storybook (`pnpm build-storybook`) is not part of the game: a rebuild of it must not reload the page.
    watch: { usePolling: true, interval: 300, ignored: ['**/storybook-static/**'] },
    proxy: verifier
      ? {
          '/api': { target: verifier, changeOrigin: true, xfwd: true },
          // the share page of a Trophy Room, which a rewrite serves in production (vercel.json)
          '^/angler/0x[0-9a-fA-F]{40}$': { target: verifier, changeOrigin: true, xfwd: true, rewrite: (path) => `/api/share?address=${path.slice('/angler/'.length)}` },
        }
      : undefined,
  },
  // The game has one page. Without this, the dev server looks for dependencies in every .html file under this
  // folder, a built Storybook included.
  optimizeDeps: { entries: ['index.html'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1000 },
});
