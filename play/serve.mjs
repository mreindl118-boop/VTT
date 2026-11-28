// Two-screen play: serves this build of mistLAB from this folder on this computer only, and opens the DM window.
// Run it with "Start mistLAB.cmd" (Windows) or `node play/serve.mjs [folder]`. Nothing leaves the machine.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(process.argv[2] ?? join(here, 'app'));
const webRoot = resolve(process.env.MISTLAB_WEB ?? join(root, '..', 'web'));
// A fixed port: the browser keeps the campaign by address, so the same address finds the same save next time.
const PORT = Number(process.env.MISTLAB_PORT ?? 5650);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };
// each map opens alone (nested=0): on a TV that is the lighter view, and a building never takes the map from its town
const url = `http://127.0.0.1:${PORT}/?nosw&nested=0`;
const display = `http://127.0.0.1:${PORT}/?nosw&nested=0&display=player`;

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    // the local files already work offline: no service worker, so a newer folder is never hidden by an old cache
    if (p === '/sw.js') { res.writeHead(404); res.end(); return; }
    // the relationship web lives beside the app (the `web` folder), so a new build of the app never wipes it
    const base = p.startsWith('/web/') ? webRoot : root;
    const file = normalize(join(base, base === webRoot ? p.slice(4) : p));
    if (file !== base && !file.startsWith(base + sep)) { res.writeHead(403); res.end(); return; }
    // the DM's web is never handed to the Player Display, whatever asks for it there
    if (base === webRoot && !/^players\.html$/i.test(file.slice(base.length + 1)) && /[?&]display=player\b/.test(String(req.headers.referer ?? ''))) { res.writeHead(403); res.end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end('Not found'); }
});
const open = () => {
  if (process.env.MISTLAB_NO_OPEN) return;
  const run = (cmd, args) => { try { spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref(); } catch { /* the address is printed below */ } };
  const go = (u) => {
    // no shell on Windows: cmd would cut the address at its first & (rundll32 hands it to the default browser whole)
    if (process.platform === 'win32') run('rundll32', ['url.dll,FileProtocolHandler', u]);
    else if (process.platform === 'darwin') run('open', [u]);
    else run('xdg-open', [u]);
  };
  go(url);
  // the players' window too, a moment later (the tab titled "mistLAB · Player Display"): drag it to the TV
  setTimeout(() => go(display), 2500);
};
server.on('error', (e) => {
  // already running (a second double-click): just open the window again
  if (e.code === 'EADDRINUSE') { console.log(`mistLAB is already running at ${url}`); open(); setTimeout(() => process.exit(0), 4000); }
  else { console.error(e.message); process.exit(1); }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`mistLAB is running at ${url}\nTwo tabs open: mistLAB (yours) and mistLAB · Player Display (drag that one to the TV).\nKeep this window open while you play. Close it to stop.`);
  open();
});
