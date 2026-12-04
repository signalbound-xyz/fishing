/** Shared app state outside the game save: the connected account and a tiny pub/sub for re-rendering. */
import type { Wallet } from './clients';

export interface State {
  wallet: Wallet | null;
  /** Fluent Connect widget status ('off' when it is not configured). */
  fluentStatus: 'off' | 'restoring' | 'connecting' | 'connected' | 'disconnected';
  connecting: boolean;
  /** The X (Twitter) handle of the signed-in person, as Fluent Connect reports it; null when there is none. */
  xHandle: string | null;
  /** The picture of that person's linked X account, as Fluent Connect reports it; null when there is none. */
  avatarUrl: string | null;
}

export const state: State = { wallet: null, fluentStatus: 'off', connecting: false, xHandle: null, avatarUrl: null };

const listeners = new Set<() => void>();
export const subscribe = (f: () => void): void => void listeners.add(f);
let emitQueued = false;
/** Re-renders everything once, after the current task. */
export function emit(): void {
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => {
    emitQueued = false;
    listeners.forEach((f) => f());
  });
}
