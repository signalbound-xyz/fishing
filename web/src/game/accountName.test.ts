import { describe, expect, it } from 'vitest';
import { accountName, cleanHandle, handleOf, shortAddress } from './accountName';

const ME = '0x92b70EDC8975E9Cac4dB54C75c136465817Bb8C7';
const OTHER = '0x99f7b851371eD7f2ae5641c82bB4a61C30484791';

describe('what an account is called', () => {
  it('is the X handle for the signed-in player who has one', () => {
    expect(accountName(ME, { address: ME, xHandle: 'CryptoFisher' })).toBe('@CryptoFisher');
    // the same account however its address is written
    expect(accountName(ME.toLowerCase(), { address: ME, xHandle: 'CryptoFisher' })).toBe('@CryptoFisher');
    expect(accountName(ME, { address: ME.toLowerCase(), xHandle: '@CryptoFisher' })).toBe('@CryptoFisher');
  });

  it('is the short address without a handle', () => {
    expect(accountName(ME, { address: ME, xHandle: null })).toBe('0x92b7…b8C7');
    expect(accountName(ME, { address: ME })).toBe(shortAddress(ME));
    expect(accountName(ME, {})).toBe(shortAddress(ME));
  });

  it('never gives the player\'s handle to another account', () => {
    expect(accountName(OTHER, { address: ME, xHandle: 'CryptoFisher' })).toBe(shortAddress(OTHER));
    expect(handleOf(OTHER, { address: ME, xHandle: 'CryptoFisher' })).toBeNull();
    // nobody signed in: a handle left over names nobody
    expect(accountName(ME, { address: null, xHandle: 'CryptoFisher' })).toBe(shortAddress(ME));
  });

  it('falls back to the address when the handle is not one X could have given', () => {
    for (const bad of ['', 'sixteen_chars_12', 'with space', '<img src=x onerror=alert(1)>', 'имя', 'a-b', '@@x'])
      expect(accountName(ME, { address: ME, xHandle: bad })).toBe(shortAddress(ME));
  });

  it('cleans a handle', () => {
    expect(cleanHandle('@PixelAngler')).toBe('PixelAngler');
    expect(cleanHandle('fifteen_chars_1')).toBe('fifteen_chars_1');
    expect(cleanHandle(undefined)).toBeNull();
    expect(cleanHandle(42)).toBeNull();
  });
});
