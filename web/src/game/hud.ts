/**
 * The header's numbers as text. A balance has to stay readable in a narrow header whatever its size, so a large
 * one is shortened; the exact number is always one hover (or one screen-reader phrase) away.
 */

/** The whole number, with thousands separated: `12,345`. */
export const exactAmount = (n: number): string => Math.max(0, Math.floor(n)).toLocaleString('en-US');

const UNITS: [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/**
 * A balance in at most six characters: exact below 100,000 (`99,999`), then `123.4K`, `1.23M`, `12.34M`, `123.4M`, `1.23B`.
 * Never rounded up: the header does not show more than the player holds.
 */
export function compactAmount(n: number): string {
  const v = Math.max(0, Math.floor(n));
  if (v < 100_000) return exactAmount(v);
  for (const [size, unit] of UNITS) {
    if (v < size) continue;
    const x = v / size;
    // three significant digits, cut off rather than rounded
    const digits = x >= 100 ? 1 : 2;
    const cut = Math.floor(x * 10 ** digits) / 10 ** digits;
    return `${cut.toLocaleString('en-US', { maximumFractionDigits: digits })}${unit}`;
  }
  return exactAmount(v);
}

/** Is the short form another text than the exact one (and so worth a hint with the exact number). */
export const isCompacted = (n: number): boolean => compactAmount(n) !== exactAmount(n);
