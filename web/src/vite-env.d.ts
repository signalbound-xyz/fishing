/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RPC_URL?: string;
  readonly VITE_CHAIN_ID?: string;
  /** `local` runs the game in the browser, without the contracts. */
  readonly VITE_GAME_MODE?: string;
  /** `off` stops the in-browser gameplay telemetry (see src/play/telemetry.ts). On by default; nothing is sent anywhere. */
  readonly VITE_TELEMETRY?: string;
  /** Where the daily reward verifier answers (web/DAILY_REWARDS.md). Default: /api/daily-reward on the game's own origin. */
  readonly VITE_DAILY_REWARD_API?: string;
  /** Fluent Connect app id (app_…) from the Fluent Dashboard. */
  readonly VITE_FLUENT_APP_ID?: string;
  /** Fluent Connect login client (client-…) issued by Fluent. */
  readonly VITE_FLUENT_PRIVY_CLIENT_ID?: string;
  /** `1` allows the made-up Season Hunt preview outside a development server: set by the catalogue of the interface (Storybook) only. */
  readonly VITE_HUNT_DEMO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
