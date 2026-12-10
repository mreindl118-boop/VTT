// The DM's side of recaps: the sheet that opens a recap file (kept on this device, like the other packs, and never in
// the campaign's state), lists its beats and plays it here or on the Player Display; the small remote the DM holds
// while the display plays; and the display's own listener.
import type { App } from '../app';
import type { Sheet } from '../state/campaign';
import type { Problem, Recap } from '../core/recap';
import { beatSeconds } from '../core/recap';
import { checkRecap, playRecap, type RecapPlayer } from './recap';
import { ICON } from './icons';
import { esc } from './text';

const KEY = 'mistlab.recap';
const get = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const put = (v: string | null): void => { try { if (v === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch { /* no storage: the recap lasts until the page closes */ } };

/** The recap that came with the page (window.__MISTLAB_PACKS__.recap: the owner's, never in git), if any. */
const baked = (): unknown => (window as unknown as { __MISTLAB_PACKS__?: { recap?: unknown } }).__MISTLAB_PACKS__?.recap;
/** The characters a recap may stand on the maps: the roster's, and the page's own party pack's where the roster has
 *  not taken them in yet. */
function cast(app: App): Sheet[] { return app.state.roster.filter((s) => s.kind === 'pc'); }

let playing: RecapPlayer | null = null;
/** Play a recap in this window (one at a time). */
async function playHere(app: App, recap: Recap, roster: Sheet[], from = 0, tell = false): Promise<void> {
  if (playing || app.recapOn) return;
  playing = await playRecap(app, recap, { roster, from,
    onAt: tell ? (beat, total, paused) => app.sendRecap({ kind: 'recap', op: 'at', beat, total, paused }) : undefined,
    onEnd: () => { playing = null; if (tell) app.sendRecap({ kind: 'recap', op: 'ended' }); } });
}

/** The Player Display plays what the DM window sends, and takes the remote's taps. */
export function installRecapDisplay(app: App): void {
  app.onRecapMsg = (m) => {
    if (m.op === 'play') {
      const roster = (Array.isArray(m.roster) ? m.roster : []) as Sheet[];
      void checkRecap(m.recap, roster).then(({ recap }) => { playing?.stop(); playing = null; const go = (): void => { if (app.recapOn) { setTimeout(go, 120); return; } void playHere(app, recap, roster, m.from ?? 0, true); }; go(); });
    } else if (m.op === 'stop') playing?.stop();
    else if (m.op === 'next') playing?.next();
    else if (m.op === 'prev') playing?.prev();
    else if (m.op === 'pause') playing?.pause();
  };
}

/** The DM's remote while the display plays: where it is, and back, pause, on, end. */
function remote(app: App, recap: Recap): void {
  document.querySelector('.recap-remote')?.remove();
  const bar = document.createElement('div');
  bar.className = 'recap-remote';
  bar.innerHTML = `<span class="rr-at">Recap on the display…</span><button data-r="prev" aria-label="Previous beat">&#9664;&#9664;</button><button data-r="pause" aria-label="Pause or resume">&#10073;&#10073;</button><button data-r="next" aria-label="Next beat">&#9654;&#9654;</button><button data-r="stop">End</button>`;
  document.body.append(bar);
  const at = bar.querySelector<HTMLElement>('.rr-at')!;
  const done = (): void => { bar.remove(); app.onRecapMsg = undefined; };
  app.onRecapMsg = (m) => {
    if (m.op === 'at') at.textContent = `Recap on the display · ${m.beat + 1} of ${m.total}${m.paused ? ' · paused' : ''} · ${recap.beats[m.beat]?.splash ?? ''}`;
    else if (m.op === 'ended') done();
  };
  bar.addEventListener('click', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.r as 'prev' | 'pause' | 'next' | 'stop' | undefined; if (!r) return;
    app.sendRecap({ kind: 'recap', op: r });
    if (r === 'stop') done(); // (a display that has gone away never answers)
  });
}

export function openRecapSheet(app: App): void {
  const back = document.createElement('div');
  back.className = 'sheet-backdrop';
  let recap: Recap | null = null, problems: Problem[] = [], raw: unknown = null;
  const load = async (text: string | null): Promise<void> => {
    raw = null; recap = null; problems = [];
    if (text) { try { raw = JSON.parse(text); } catch { problems = [{ level: 'error', text: 'The file is not JSON.' }]; } }
    else raw = baked() ?? null;
    if (raw) ({ recap, problems } = await checkRecap(raw, cast(app)));
    if (recap && !recap.beats.length) recap = null;
    render();
  };
  const render = (): void => {
    const errs = problems.filter((p) => p.level === 'error').length;
    const secs = recap ? Math.round(recap.beats.reduce((n, b) => n + beatSeconds(b) + 1.5, 0)) : 0;
    back.querySelector('.rs-body')!.innerHTML = recap
      ? `<p><b>${esc(recap.title)}</b> · ${recap.beats.length} beats · about ${Math.floor(secs / 60)} min ${secs % 60} s${recap.through !== undefined ? ` · through Session ${recap.through}` : ''}</p>
        ${problems.length ? `<details${errs ? ' open' : ''}><summary>${errs} not staged as written · ${problems.length - errs} warnings</summary><ul class="rs-problems">${problems.map((p) => `<li class="${p.level}">${p.beat ? `<b>${esc(p.beat)}</b> ` : ''}${esc(p.text)}</li>`).join('')}</ul></details>` : ''}
        <ol class="rs-beats">${recap.beats.map((b, i) => `<li data-beat="${i}" title="Play here from this beat"><b>${esc(b.splash)}</b><span>${esc(b.sub ?? '')}</span></li>`).join('')}</ol>
        <div class="rs-row"><button class="primary" data-a="here">Play in this window</button><button data-a="display">Play on the Player Display</button></div>
        <p class="hint">Space pauses, the arrow keys step, Esc ends. The table is set aside while it plays and comes back exactly as it was. Everything in a recap is shown to the players: write it from what they saw.</p>`
      : `${problems.map((p) => `<p class="hint">${esc(p.text)}</p>`).join('')}<p class="hint">No recap loaded. Open the recap file from your session notes. It stays on this device.</p>`;
  };
  back.innerHTML = `<div class="sheet recap-sheet page"><header><h2>Session recap</h2><button class="icon close" aria-label="Close" data-tip="Close">${ICON.close}</button></header>
    <div class="sheet-body"><div class="row"><label class="button"><input type="file" accept=".json,application/json" hidden data-f="file">Open recap…</label><button data-a="clear">Forget recap</button></div><div class="rs-body"></div></div></div>`;
  back.addEventListener('change', (ev) => { const el = ev.target as HTMLInputElement; if (el.dataset.f === 'file' && el.files?.[0]) void el.files[0].text().then((text) => { put(text); return load(text); }); });
  back.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === back || t.closest('.close')) return back.remove();
    const beat = t.closest<HTMLElement>('[data-beat]')?.dataset.beat, a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'clear') { put(null); void load(null); return; }
    if (!recap) return;
    if (a === 'here' || beat !== undefined) { back.remove(); void playHere(app, recap, cast(app), Number(beat ?? 0)); }
    else if (a === 'display') { back.remove(); app.sendRecap({ kind: 'recap', op: 'play', recap: raw, roster: cast(app) }); remote(app, recap); }
  });
  document.body.appendChild(back);
  void load(get());
}
