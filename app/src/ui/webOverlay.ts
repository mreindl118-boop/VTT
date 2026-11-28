// The relationship web over the map (core/webPage.ts). The DM window frames the DM's page; the Player Display frames
// the players' page in a sandbox with its own storage, so nothing the DM's page keeps in this browser can reach it.
import { webAllowed, webPage, type WebMode } from '../core/webPage';
import { ICON } from './icons';

export interface WebOverlay { open(): void; close(): void; toggle(): void; readonly isOpen: boolean }

/** Whether this window's page is there and is the kind this window may show. */
export async function hasWeb(mode: WebMode): Promise<boolean> {
  try {
    const r = await fetch(webPage(mode), { cache: 'no-store' });
    return r.ok && webAllowed(mode, await r.text());
  } catch { return false; }
}

export interface WebOverlayOpts {
  /** DM window only: the players' web is showing on the Player Display. */
  onDisplay?: () => boolean;
  setOnDisplay?: (on: boolean) => void;
}

export function webOverlay(mode: WebMode, opts: WebOverlayOpts = {}): WebOverlay {
  let el: HTMLElement | null = null;
  const tv = () => el?.querySelector<HTMLElement>('.webov-tv')?.setAttribute('aria-pressed', String(!!opts.onDisplay?.()));
  const build = (): HTMLElement => {
    const d = document.createElement('div');
    d.className = `webov webov-${mode}`;
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', mode === 'dm' ? 'Relationship web' : 'What the party knows');
    d.innerHTML = `<header><h2>${mode === 'dm' ? 'Web · DM' : 'What the party knows'}</h2>`
      + (mode === 'dm' && opts.setOnDisplay ? `<button type="button" class="webov-tv" aria-pressed="false">${ICON.display}<span>Show the players' web on the display</span></button>` : '')
      + `<button type="button" class="icon webov-close" aria-label="Close the web">${ICON.close}</button></header>`;
    const f = document.createElement('iframe');
    f.title = mode === 'dm' ? 'Relationship web' : 'What the party knows';
    // the players' page runs apart from this window: its own empty storage, no way to read this one's
    if (mode !== 'dm') f.setAttribute('sandbox', 'allow-scripts');
    f.src = webPage(mode);
    // Esc closes from inside the DM's page too (the same address, so its keys can be heard)
    if (mode === 'dm') f.addEventListener('load', () => { try { f.contentWindow?.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element)?.tagName ?? '')) api.close(); }); } catch { /* not ours to hear */ } });
    d.append(f);
    d.querySelector('.webov-close')!.addEventListener('click', () => api.close());
    d.querySelector('.webov-tv')?.addEventListener('click', () => { opts.setOnDisplay?.(!opts.onDisplay?.()); tv(); });
    document.body.append(d);
    return d;
  };
  const api = {
    get isOpen() { return !!el && !el.hidden; },
    open() { el ??= build(); el.hidden = false; tv(); },
    close() { if (el) el.hidden = true; },
    toggle() { if (api.isOpen) api.close(); else api.open(); },
  };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && api.isOpen) { e.stopPropagation(); api.close(); } }, true);
  return api;
}
