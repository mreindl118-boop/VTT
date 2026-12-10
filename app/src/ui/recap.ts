// The recap player: "previously, at this table", shown before a session starts. It plays a recap (core/recap.ts) in
// this window: each beat's splash slams in as a pulp-cover card, the card cuts away to the moment staged on its map
// (the table's own miniatures, standing, fighting, fallen, moving), the camera drifts, and the splash stays in the
// corner with its line of subtext underneath. The table's state is set aside while it plays (app.beginRecap) and is
// back when it ends. It plays wherever it is started: in the DM's window, or on the Player Display when the DM window
// sends it there (the DM then holds a small remote).
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { App } from '../app';
import type { Sheet } from '../state/campaign';
import { bounds, type Vec2 } from '../core/geometry';
import { actorAt, actorDown, actorFacing, beatSeconds, cameraAt, cuesOf, eyeOf, stageOf, validateRecap, type Problem, type Recap, type RecapBeat } from '../core/recap';
import { BESTIARY } from '../bestiary';
import { builtPaths, loadLocation } from '../data';
import './recap.css';

/** The stand-in location a recap's "fight" is filed under: the pieces take their fighting poses, and the app's own
 *  fight (its turn bar, its ranges) finds none on the open map. */
const FIGHT_OFFSTAGE = '(recap)';
/** The shortest time a splash card stays up before the scene behind it shows, ms. */
const CARD_MS = 1500;
/** A little of the DM's work light on the staged moment, so a dark cellar still reads from across the room. What
 *  the players have not found stays dark: this lifts the light, not the fog. */
const STAGE_LIGHT = 0.4;

/** Check a recap against this build and the roster it will play with. Only the maps its beats name are read. */
export async function checkRecap(raw: unknown, roster: Sheet[]): Promise<{ recap: Recap; problems: Problem[] }> {
  const scenes = new Map<string, { levels: { id: string; keys: string[] }[] }>();
  const named = new Set(((raw as { beats?: { scene?: unknown }[] })?.beats ?? []).map((b) => b?.scene).filter((p): p is string => typeof p === 'string' && builtPaths.has(p)));
  await Promise.all([...named].map(async (p) => { try { const { scene } = await loadLocation(p); scenes.set(p, { levels: scene.levels.map((l) => ({ id: l.id, keys: l.rooms.map((r) => r.key) })) }); } catch { /* not loadable: the beat plays as a card */ } }));
  return validateRecap(raw, { creatures: new Set(BESTIARY.map((e) => e.id)), sheets: new Set(roster.map((s) => s.id)), scenes });
}

export interface RecapPlayer { stop(): void; next(): void; prev(): void; pause(): void; readonly index: number; readonly paused: boolean }
export interface PlayOptions {
  roster: Sheet[];
  /** The beat to start on. */
  from?: number;
  /** Called as the player comes to each beat, pauses or resumes. */
  onAt?: (beat: number, total: number, paused: boolean) => void;
  onEnd?: () => void;
}

const raf = () => new Promise<number>((r) => requestAnimationFrame(r));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Play a checked recap in this window. Resolves to the player's handle once the table is set aside, or to null when a
 *  recap is already playing here. */
export async function playRecap(app: App, recap: Recap, opts: PlayOptions): Promise<RecapPlayer | null> {
  if (!recap.beats.length || !(await app.beginRecap(opts.roster))) return null;
  const el = document.createElement('div');
  el.className = 'recap';
  el.innerHTML = `
    <div class="recap-bars" aria-hidden="true"><i></i><i></i></div>
    <div class="recap-vignette" aria-hidden="true"></div>
    <div class="recap-corner"><span class="recap-session"></span><span class="recap-pips" aria-hidden="true"></span></div>
    <div class="recap-title" aria-hidden="true"><span class="recap-kicker"></span><b class="recap-splash"></b></div>
    <p class="recap-caption" aria-hidden="true"></p>
    <div class="recap-card" role="status" aria-live="polite"><div class="recap-burst" aria-hidden="true"></div><div class="recap-card-in"><span class="recap-kicker"></span><b class="recap-splash"></b><p class="recap-sub"></p></div></div>
    <div class="recap-ctl"><button type="button" data-r="prev" aria-label="Previous beat">&#9664;&#9664;</button><button type="button" data-r="pause" aria-label="Pause or resume">&#10073;&#10073;</button><button type="button" data-r="next" aria-label="Next beat">&#9654;&#9654;</button><button type="button" data-r="full" aria-label="Full screen">Full screen</button><button type="button" data-r="stop" aria-label="End the recap">End</button></div>`;
  document.body.append(el);
  document.body.classList.add('recap-on');
  const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const card = $('.recap-card'), title = $('.recap-title'), caption = $('.recap-caption'), pips = $('.recap-pips'), session = $('.recap-session'), ctl = $('.recap-ctl');
  pips.innerHTML = recap.beats.map(() => '<i></i>').join('');

  let index = Math.max(0, Math.min(recap.beats.length - 1, opts.from ?? 0)), run = 0, paused = false, over = false, hideCtl = 0;
  const say = () => opts.onAt?.(index, recap.beats.length, paused);

  /** The middle of a room on the open level, by key. */
  const mid = (key: string): Vec2 | undefined => { const r = app.level.rooms.find((x) => x.key === key); if (!r) return undefined; const b = bounds([r.polygon]); return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; };

  const look = (b: RecapBeat, k: number): void => {
    const v = cameraAt(b, k, mid); if (!v) return;
    const w = app.world, y = app.level.elevationFt, e = eyeOf(v);
    w.controls.target.copy(app.toWorld3(v.target[0], y, v.target[1]));
    w.camera.position.copy(app.toWorld3(e.x, y + e.y, e.z));
    w.camera.lookAt(w.controls.target);
    w.setWorkLight(STAGE_LIGHT); // (the app sets it back to the players' darkness each time the stage is rebuilt)
  };

  /** Move, turn and animate the pieces already standing (no rebuild): `t` is seconds into the beat. */
  const pose = (b: RecapBeat, k: number, t: number): void => {
    const pieces = app.recapPieces();
    for (const a of b.actors ?? []) {
      const g = pieces.get(`recap-${a.id ?? a.who}`); if (!g) continue;
      const { pos } = actorAt(a, k), down = actorDown(a, k), face = actorFacing(a, pos);
      g.position.x = pos[0]; g.position.z = pos[1];
      const baseY = (g.userData.recapY ??= g.position.y) as number;
      const lift = a.up ?? 0; // (a ledge, a dais, a stair: the feet stand that far above the floor)
      g.position.y = baseY + lift; g.rotation.set(0, down ? (g.userData.recapYaw as number | undefined) ?? face ?? 0 : face ?? 0, 0);
      if (!down) {
        g.userData.recapYaw = g.rotation.y;
        if (a.act === 'spin') g.rotation.y += t * 7;
        else if (a.act === 'hop') g.position.y = baseY + lift + Math.abs(Math.sin(t * 5.5)) * 1.4;
        else if (a.act === 'shake') { g.position.x += Math.sin(t * 43) * 0.16; g.position.z += Math.cos(t * 37) * 0.16; }
        else if (a.act === 'sway') g.rotation.z = Math.sin(t * 2.2) * 0.09;
      }
    }
    app.world.invalidate();
  };

  /** Name tags stay off (the splash does the talking) but for the actors that ask for one. */
  const tags = (b: RecapBeat): void => {
    for (const [id, g] of app.recapPieces()) {
      const a = (b.actors ?? []).find((x) => `recap-${x.id ?? x.who}` === id);
      const sheet = a && opts.roster.some((s) => s.id === a.who);
      g.traverse((o) => { const l = o as CSS2DObject; if (!(l as unknown as { isCSS2DObject?: boolean }).isCSS2DObject) return; if (a?.label && (sheet || a.as)) l.element.classList.add('recap-tag'); else { l.visible = false; l.element.style.display = 'none'; } });
    }
  };

  const stage = async (b: RecapBeat, k: number): Promise<boolean> => {
    if (!b.scene) return false;
    let location = app.cur?.path === b.scene ? app.cur.scene.location : '';
    if (!location) { try { location = (await loadLocation(b.scene)).scene.location; } catch { return false; } }
    const s = stageOf(b, k, opts.roster, location);
    if (s.encounter) s.encounter = { ...s.encounter, location: FIGHT_OFFSTAGE };
    const first = cameraAt(b, 0, () => undefined);
    const ok = await app.stageRecap(b.scene, b.level, s, { day: b.day, hour: b.hour }, first?.target);
    if (ok) { tags(b); pose(b, k, 0); }
    return ok;
  };

  const dress = (b: RecapBeat): void => {
    el.dataset.tone = b.tone ?? 'grim';
    for (const k of el.querySelectorAll<HTMLElement>('.recap-kicker')) { k.textContent = b.kicker ?? ''; k.hidden = !b.kicker; }
    for (const s of el.querySelectorAll<HTMLElement>('.recap-splash')) { s.textContent = b.splash; s.dataset.len = b.splash.length > 16 ? 'long' : b.splash.length > 9 ? 'mid' : 'short'; }
    $('.recap-sub').textContent = b.sub ?? ''; caption.textContent = b.sub ?? ''; caption.hidden = !b.sub;
    session.textContent = b.session === undefined ? recap.title : `Session ${b.session}`;
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i <= index));
  };

  /** Hold for `ms` of playing time (a pause stops the clock); false when the beat was left meanwhile. */
  const hold = async (ms: number, mine: number, each?: (elapsed: number) => void): Promise<boolean> => {
    let elapsed = 0, last = performance.now();
    while (elapsed < ms) {
      const now = await raf();
      if (mine !== run) return false;
      if (!paused) elapsed += Math.min(250, now - last); // (a stalled frame does not eat the beat)
      last = now; each?.(Math.min(elapsed, ms));
    }
    return true;
  };

  const play = async (i: number): Promise<void> => {
    const mine = ++run;
    index = i; say();
    const b = recap.beats[i], ms = beatSeconds(b) * 1000;
    // the card slams in and covers the window while the map behind it is made ready
    el.classList.remove('scene'); card.classList.remove('in'); void card.offsetWidth; dress(b); card.classList.add('in');
    const t0 = performance.now();
    const up = await stage(b, 0);
    if (mine !== run) return;
    if (up) { look(b, 0); await raf(); await raf(); await wait(Math.max(350, CARD_MS - (performance.now() - t0))); }
    if (mine !== run) return;
    if (up) {
      // the card cuts away: the splash rides in the corner, the line sits underneath, the moment plays
      title.classList.remove('in'); caption.classList.remove('in'); void title.offsetWidth;
      el.classList.add('scene'); title.classList.add('in'); caption.classList.add('in');
      const cues = cuesOf(b); let passed = 0, busy = false;
      const done = await hold(ms, mine, (elapsed) => {
        const k = elapsed / ms;
        look(b, k);
        if (!busy && passed < cues.length && k >= cues[passed]) { busy = true; passed = cues.filter((c) => c <= k).length; void stage(b, k).then(() => { busy = false; }); }
        else if (!busy) pose(b, k, elapsed / 1000);
      });
      if (!done) return;
    } else if (!(await hold(Math.max(ms, CARD_MS + 1200), mine))) return;
    if (i + 1 < recap.beats.length) void play(i + 1); else void finish();
  };

  const finish = async (): Promise<void> => {
    if (over) return;
    over = true; ++run;
    card.classList.remove('in'); el.classList.remove('scene'); el.classList.add('out');
    removeEventListener('keydown', onKey, true); removeEventListener('pointermove', wake);
    await app.endRecap();
    document.body.classList.remove('recap-on');
    el.remove();
    opts.onEnd?.();
  };

  const player: RecapPlayer = {
    stop: () => void finish(),
    next: () => { if (over) return; if (index + 1 < recap.beats.length) void play(index + 1); else void finish(); },
    prev: () => { if (!over) void play(Math.max(0, index - 1)); },
    pause: () => { if (over) return; paused = !paused; el.classList.toggle('paused', paused); say(); },
    get index() { return index; },
    get paused() { return paused; },
  };
  const onKey = (e: KeyboardEvent): void => {
    const k = e.key;
    if (k === 'Escape') player.stop(); else if (k === ' ' || k === 'k') player.pause(); else if (k === 'ArrowRight' || k === 'PageDown') player.next(); else if (k === 'ArrowLeft' || k === 'PageUp') player.prev(); else return;
    e.preventDefault(); e.stopPropagation();
  };
  const wake = (): void => { ctl.classList.add('on'); clearTimeout(hideCtl); hideCtl = window.setTimeout(() => ctl.classList.remove('on'), 2500); };
  addEventListener('keydown', onKey, true); addEventListener('pointermove', wake);
  ctl.addEventListener('click', (e) => {
    const r = (e.target as HTMLElement).closest<HTMLElement>('button')?.dataset.r;
    if (r === 'prev') player.prev(); else if (r === 'next') player.next(); else if (r === 'pause') player.pause(); else if (r === 'stop') player.stop();
    else if (r === 'full') { if (document.fullscreenElement) void document.exitFullscreen?.(); else void document.documentElement.requestFullscreen?.().catch(() => {}); }
  });
  void play(index);
  return player;
}
