/** The pixel fish as an SVG element: the pixels themselves are in game/fishPixels.ts. */
import { SPECIES } from '../game/content';
import { FISH_H as H, FISH_W as W, fishPixels, isGhostly } from '../game/fishPixels';

const NS = 'http://www.w3.org/2000/svg';

interface Opts {
  /** Undiscovered: a flat dark shape. */
  silhouette?: boolean;
  label?: string;
}

export function fishSprite(speciesId: number, opts: Opts = {}): SVGSVGElement {
  const sp = SPECIES[speciesId];
  const px = fishPixels(speciesId);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('class', `pxi fish-sprite${isGhostly(speciesId) && !opts.silhouette ? ' ghostly' : ''}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', opts.label ?? (opts.silhouette ? 'Undiscovered fish' : sp?.name ?? 'Fish'));
  for (const [k, col] of px) {
    const [x, y] = k.split(',');
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x);
    r.setAttribute('y', y);
    r.setAttribute('width', '1');
    r.setAttribute('height', '1');
    r.setAttribute('fill', opts.silhouette ? '#2a3137' : col);
    svg.append(r);
  }
  return svg;
}

/** The sprite in the square framed slot used by cards. */
export function fishArt(speciesId: number, opts: Opts & { cls?: string } = {}): HTMLElement {
  const el = document.createElement('div');
  el.className = `nft-img fish-art ${opts.cls ?? ''}`;
  el.append(fishSprite(speciesId, opts));
  return el;
}
