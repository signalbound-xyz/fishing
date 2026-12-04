/**
 * The header's wiring, read from the sources: the parts of it that need the whole app, a wallet or a stylesheet to
 * run, and that a tidy-up could quietly undo. How the header behaves on a page is in ui/header.test.ts,
 * ui/settingsMenu.test.ts and ../ui/popover.test.ts.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const at = (path: string): URL => new URL(path, import.meta.url);
const src = (path: string): string => readFileSync(at(path), 'utf8');

function everySource(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const next = new URL(`${e.name}${e.isDirectory() ? '/' : ''}`, dir);
    return e.isDirectory() ? everySource(next) : /\.(ts|tsx)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [next.pathname] : [];
  });
}

describe('one Settings for the whole site', () => {
  const settings = src('./ui/settingsMenu.ts');
  const landing = src('./ui/landing.ts');
  const header = src('./ui/header.ts');

  it('the front page and the game draw the same two buttons', () => {
    expect(landing).toContain("import { onUtilChange, quickMute, settingsButton } from './settingsMenu';");
    expect(landing).toContain("quickMute('landing'), settingsButton('landing')");
    expect(header).toContain("quickMute('header')");
    expect(header).toContain("settingsButton('header')");
  });

  it('Settings keeps nothing itself: the sound is audio/settings.ts, the time of day is daytime.ts', () => {
    expect(settings).toContain("import { audio, soundSettings } from '../../audio';");
    expect(settings).toMatch(/import \{[^}]*setTimeSetting[^}]*\} from '\.\.\/\.\.\/daytime';/);
    expect(settings).not.toMatch(/localStorage|sessionStorage|createSoundSettings/);
  });

  it('the old switch and the old volume menu are gone, and nothing asks for them', () => {
    expect(existsSync(at('./ui/timeSwitch.ts'))).toBe(false);
    expect(existsSync(at('./ui/soundControl.ts'))).toBe(false);
    const asking = everySource(at('../')).filter((f) => /timeSwitch|soundControl/.test(readFileSync(f, 'utf8')));
    expect(asking).toEqual([]);
  });

  it('the front page is a visitor\'s: it draws no game HUD and no account menu', () => {
    expect(landing).not.toMatch(/playerHud|loadingHud|accountButton|from '\.\/hud'|from '\.\/accountMenu'/);
  });
});

describe('the account, as the app keeps it', () => {
  const app = src('./app.ts');
  const fluent = src('../fluent.tsx');

  it('takes the handle and the picture from the sign-in as it is now', () => {
    expect(app).toContain('state.xHandle = cleanHandle(s.xHandle);');
    expect(app).toContain('state.avatarUrl = safeAvatar(s.avatarUrl);');
    // the widget reports them for the connected person only
    expect(fluent).toContain("xHandle: st === 'connected' ? userXHandle : undefined");
    expect(fluent).toContain("avatarUrl: st === 'connected' ? userAvatarUrl : undefined");
  });

  it('drops both when the widget says nobody is signed in, and at once on Log out', () => {
    expect(app).toMatch(/else if \(s\.status === 'disconnected'\) \{\s*state\.xHandle = null;\s*state\.avatarUrl = null;\s*\}/);
    expect(app).toMatch(/disconnect: \(\) => \{\s*signingOut = true;\s*state\.wallet = null;\s*state\.xHandle = null;\s*state\.avatarUrl = null;/);
  });

  it('opens the Fluent account from the menu, and signs in and out through Fluent Connect only', () => {
    expect(app).toContain('connectFluent: openFluentConnect,');
    expect(app).toContain('openAccount: openFluentAccount,');
    const menu = src('./ui/accountMenu.ts');
    expect(menu).toContain('return on?.openAccount();');
    expect(menu).toContain('return on?.disconnect();');
    expect(menu).toContain('forget: true');
  });
});

describe('the header on a phone', () => {
  const css = src('../styles/header.css');
  const phone = css.slice(css.indexOf('@media (max-width: 680px)'));

  it('is part of the page and scrolls away with it: nothing fixed covers the fishing controls', () => {
    expect(phone).toMatch(/\.header \{\s*position: static;/);
    // the one fixed thing in the stylesheet is a menu, which is there only while it is open
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const fixed = [...plain.matchAll(/([^{}]+)\{[^{}]*position: fixed;/g)].map((m) => m[1].trim());
    expect(fixed).toEqual(['.pop']);
  });

  it('has three rows: the brand with the utilities, the HUD, the five destinations', () => {
    expect(phone).toMatch(/'brand utils'\s*'hud hud'\s*'nav nav';/);
  });

  it('gives a thumb room on every control', () => {
    expect(phone).toMatch(/\.util-btn \{\s*min-width: 40px;\s*height: 40px;/);
    expect(phone).toMatch(/\.pop-item \{\s*min-height: 42px;/);
  });
});

describe('the stylesheet of the header', () => {
  it('is loaded by the app', () => {
    expect(src('../main.ts')).toContain("import './styles/header.css';");
  });
});
