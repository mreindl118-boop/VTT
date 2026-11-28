// The relationship web over the map: each window has one page, and the Player Display's is never the DM's
// (core/webPage.ts, ui/webOverlay.ts, play/serve.mjs).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { webAllowed, webKind, webPage, WEB_PAGES } from '../app/src/core/webPage';

const page = (kind: string) => `<!doctype html>\n<meta charset="utf-8">\n<meta name="mistlab-web" content="${kind}">\n<title>t</title>`;

describe('the web page each window opens', () => {
  it('the DM window opens the DM page and anything else the players page', () => {
    expect(webPage('dm')).toBe(WEB_PAGES.dm);
    expect(webPage('player')).toBe(WEB_PAGES.player);
    expect(webPage('anything' as never)).toBe(WEB_PAGES.player);
    expect(WEB_PAGES.player).not.toBe(WEB_PAGES.dm);
  });
  it('reads a page stamp, and only from the head of the page', () => {
    expect(webKind(page('dm'))).toBe('dm');
    expect(webKind(page('players'))).toBe('players');
    expect(webKind('<title>plain</title>')).toBeNull();
    expect(webKind('x'.repeat(5000) + page('players'))).toBeNull();
  });
  it('the Player Display refuses a DM page, an unstamped page and the app shell', () => {
    expect(webAllowed('player', page('players'))).toBe(true);
    expect(webAllowed('player', page('dm'))).toBe(false);
    expect(webAllowed('player', '<title>plain</title>')).toBe(false);
    expect(webAllowed('player', readFileSync('app/index.html', 'utf8'))).toBe(false);
    expect(webAllowed('dm', page('dm'))).toBe(true);
    expect(webAllowed('dm', page('players'))).toBe(false);
  });
  it('the channel message carries no address and the display frames its page in a sandbox', () => {
    const channel = readFileSync('app/src/state/channel.ts', 'utf8');
    expect(channel).toMatch(/\{ kind: 'web'; open: boolean \}/);
    const ui = readFileSync('app/src/ui/webOverlay.ts', 'utf8');
    expect(ui).toMatch(/if \(mode !== 'dm'\) f\.setAttribute\('sandbox', 'allow-scripts'\)/);
    // the only address the overlay ever frames is the window's own page
    expect(ui.match(/\.src = /g)).toHaveLength(1);
    expect(ui).toContain('f.src = webPage(mode)');
  });
});

describe('the launcher serves the web folder', () => {
  const PORT = 5700 + Math.floor(Math.random() * 200);
  let proc: ChildProcess;
  const get = (path: string, referer?: string) => fetch(`http://127.0.0.1:${PORT}${path}`, { headers: referer ? { referer } : {} });
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mistlab-web-'));
    mkdirSync(join(dir, 'app')); mkdirSync(join(dir, 'web'));
    writeFileSync(join(dir, 'app', 'index.html'), '<title>app</title>');
    writeFileSync(join(dir, 'secret.txt'), 'outside');
    writeFileSync(join(dir, 'web', 'dm.html'), page('dm'));
    writeFileSync(join(dir, 'web', 'players.html'), page('players'));
    writeFileSync(join(dir, 'web', 'notes.html'), page('dm'));
    proc = spawn(process.execPath, ['play/serve.mjs', join(dir, 'app')], { env: { ...process.env, MISTLAB_NO_OPEN: '1', MISTLAB_PORT: String(PORT) }, stdio: 'ignore' });
    for (let i = 0; i < 50; i++) { try { await get('/'); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    throw new Error('the launcher did not start');
  });
  afterAll(() => { proc?.kill(); });

  const display = `http://127.0.0.1:${PORT}/?nosw&nested=0&display=player`;
  it('hands both pages to the DM window', async () => {
    expect((await get('/web/dm.html', `http://127.0.0.1:${PORT}/?nosw&nested=0`)).status).toBe(200);
    expect(await (await get('/web/players.html')).text()).toContain('content="players"');
  });
  it('hands the Player Display the players page and nothing else from the folder', async () => {
    expect((await get('/web/players.html', display)).status).toBe(200);
    expect((await get('/web/dm.html', display)).status).toBe(403);
    expect((await get('/web/DM.html', display)).status).toBe(403);
    expect((await get('/web/notes.html', display)).status).toBe(403);
    expect((await get('/web/dm.html', `http://127.0.0.1:${PORT}/?display=player&nosw`)).status).toBe(403);
  });
  it('serves nothing outside the two folders', async () => {
    expect((await get('/web/..%2Fsecret.txt')).status).not.toBe(200);
    expect((await get('/..%2Fsecret.txt')).status).not.toBe(200);
    expect((await get('/web/..%2Fapp%2Findex.html')).status).not.toBe(200);
  });
});
