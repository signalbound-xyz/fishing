import { describe, expect, it } from 'vitest';
import { armedKey, attemptsKey, huntScope, staleHuntKeys, winsHeardKey } from './huntStore';

const V1 = '0xb09eA27cA0B980f4A1031FD19084F8EdA4dbe5E0';
const V2 = '0xDd9D5b9ef9C5Aef3b06e8E8Ffc1E9f5C0C06D050';
const ME = '0x92b70EDC8975E9Cac4dB54C75c136465817Bb8C7';

describe('what the hunt keeps in the browser', () => {
  it('is kept per chain and per hunt contract: season 0 of one hunt is not season 0 of the next', () => {
    const a = huntScope(20994, V1);
    const b = huntScope(20994, V2);
    expect(a).not.toBe(b);
    for (const key of [armedKey, attemptsKey, (s: string) => winsHeardKey(s, ME)]) expect(key(a)).not.toBe(key(b));
    // the same contract address on another chain is another hunt
    expect(attemptsKey(huntScope(25363, V2))).not.toBe(attemptsKey(b));
  });

  it('does not depend on how an address is written', () => {
    expect(huntScope(20994, V2)).toBe(huntScope(20994, V2.toLowerCase()));
    expect(winsHeardKey(huntScope(20994, V2), ME)).toBe(winsHeardKey(huntScope(20994, V2), ME.toLowerCase()));
  });

  it('keeps the wins heard per account', () => {
    const s = huntScope(20994, V2);
    expect(winsHeardKey(s, ME)).not.toBe(winsHeardKey(s, V1));
  });

  it('clears the names from before a hunt could be replaced, and nothing else', () => {
    const old = ['onchain-fishing:hunt-armed', `onchain-fishing:hunt-attempts:${V1.toLowerCase()}`, `onchain-fishing:hunt-wins-heard:20994:${ME.toLowerCase()}`];
    const scope = huntScope(20994, V2);
    const kept = [
      armedKey(scope),
      attemptsKey(scope),
      winsHeardKey(scope, ME),
      armedKey(huntScope(20994, V1)),
      'onchain-fishing:save',
      'onchain-fishing:burner-key',
      'onchain-fishing:room-design',
      `onchain-fishing:career:20994:${V1.toLowerCase()}:${ME.toLowerCase()}`,
      'fishing.sound',
      'something-else',
    ];
    expect(staleHuntKeys([...old, ...kept]).sort()).toEqual([...old].sort());
  });
});
