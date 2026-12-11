// The recap player: "previously, at this table", shown before a session starts. It plays a recap (core/recap.ts) in
// this window: each beat's splash slams in as a pulp-cover card, the card cuts away to the moment staged on its map
// (the table's own miniatures, standing, fighting, fallen, moving), the camera drifts, and the splash stays in the
// corner with its line of subtext underneath. The table's state is set aside while it plays (app.beginRecap) and is
// back when it ends. It plays wherever it is started: in the DM's window, or on the Player Display when the DM window
// sends it there (the DM then holds a small remote).
import * as THREE from 'three';
import type { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { App } from '../app';
import type { Sheet } from '../state/campaign';
import { bounds, type Vec2 } from '../core/geometry';
import { actorAt, actorDown, actorFacing, actorReel, beatSeconds, cameraAt, cuesOf, eyeOf, stageOf, validateRecap, type Problem, type Recap, type RecapActor, type RecapBeat, type View } from '../core/recap';
import { BESTIARY } from '../bestiary';
import { builtPaths, loadLocation } from '../data';
import { beatSound, soundBus, soundState } from './recapSound';
import { frameBeat, routeActor, sightWalls, viewScore, walkBlockers } from '../core/recapStage';
import { DEFAULT_CEILING_FT } from '../core/units';
import './recap.css';

/** The stand-in location a recap's "fight" is filed under: the pieces take their fighting poses, and the app's own
 *  fight (its turn bar, its ranges) finds none on the open map. */
const FIGHT_OFFSTAGE = '(recap)';
/** The shortest time a splash card stays up before the scene behind it shows, ms. */
const CARD_MS = 1500;
/** Stage lighting for a staged moment, by the beat's tone: a lift of the room's own light (the DM's work light), a
 *  key light from over the camera's shoulder and a rim light from behind the figures, so they read from across the
 *  room and stand off the floor. What the players have not found stays dark: this lifts the light, not the fog. */
interface StageLight { lift: number; key: [string, number]; rim: [string, number] }
const WARM: StageLight = { lift: 0.75, key: ['#ffe3b8', 1.9], rim: ['#a9c8ff', 1.1] };
const STAGE: Record<string, StageLight> = {
  scary: { lift: 0.4, key: ['#ffb08a', 1.5], rim: ['#5f9dff', 1.9] },
  grim: { lift: 0.55, key: ['#dfe4ff', 1.6], rim: ['#86a4d8', 1.3] },
};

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
    <div class="recap-ctl"><button type="button" data-r="prev" aria-label="Previous beat">&#9664;&#9664;</button><button type="button" data-r="pause" aria-label="Pause or resume">&#10073;&#10073;</button><button type="button" data-r="next" aria-label="Next beat">&#9654;&#9654;</button><button type="button" data-r="sound" aria-label="Music on or off">&#9835;</button><button type="button" data-r="full" aria-label="Full screen">Full screen</button><button type="button" data-r="stop" aria-label="End the recap">End</button></div>`;
  document.body.append(el);
  document.body.classList.add('recap-on');
  const $ = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!;
  const card = $('.recap-card'), title = $('.recap-title'), caption = $('.recap-caption'), pips = $('.recap-pips'), session = $('.recap-session'), ctl = $('.recap-ctl');
  pips.innerHTML = recap.beats.map(() => '<i></i>').join('');

  let index = Math.max(0, Math.min(recap.beats.length - 1, opts.from ?? 0)), run = 0, paused = false, over = false, hideCtl = 0;
  const say = () => opts.onAt?.(index, recap.beats.length, paused);

  /** The middle of a room on the open level, by key. */
  const mid = (key: string): Vec2 | undefined => { const r = app.level.rooms.find((x) => x.key === key); if (!r) return undefined; const b = bounds([r.polygon]); return [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; };

  // the music: an old upright tack piano playing along (ui/recapSound.ts); off when the DM has turned it off
  let muted = localStorage.getItem('mistlab.recapSound') === 'off', audio: AudioContext | null = null, bus: GainNode | null = null, playing: GainNode | null = null;
  const sound = soundState();
  try { audio = new AudioContext(); bus = audio.createGain(); bus.gain.value = muted ? 0 : 1; bus.connect(soundBus(audio)); } catch { audio = null; }
  const hush = (sec: number): void => { if (!audio || !playing) return; const g = playing.gain, now = audio.currentTime; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + sec);
    // let the beat's notes go once it is silent: left connected, finished notes keep being processed and the piano slows the page
    const done = playing; playing = null; setTimeout(() => done.disconnect(), (sec + 2) * 1000); };
  const music = (b: RecapBeat, ms: number): void => {
    if (!audio || !bus) return;
    hush(0.12); void audio.resume().catch(() => {});
    playing = beatSound(audio, bus, b.tone, audio.currentTime + 0.03, (b.scene ? CARD_MS : 0) / 1000 + Math.max(ms, b.scene ? 0 : CARD_MS + 1200) / 1000, sound);
  };
  const keyLight = new THREE.DirectionalLight('#fff', 0), rimLight = new THREE.DirectionalLight('#fff', 0);
  const unlight = (): void => { for (const l of [keyLight, rimLight]) { l.removeFromParent(); l.target.removeFromParent(); } };
  const look = (b: RecapBeat, k: number): void => {
    const v = cameraAt(b, k, mid); if (!v) return;
    const w = app.world, y = app.level.elevationFt, e = eyeOf(v);
    w.controls.target.copy(app.toWorld3(v.target[0], y, v.target[1]));
    w.camera.position.copy(app.toWorld3(e.x, y + e.y, e.z));
    w.camera.lookAt(w.controls.target);
    const L = STAGE[b.tone ?? ''] ?? WARM;
    w.setWorkLight(L.lift); // (the app sets it back to the players' darkness each time the stage is rebuilt)
    if (!keyLight.parent) { w.scene.add(keyLight, keyLight.target, rimLight, rimLight.target); }
    // the key comes from over the camera's left shoulder, the rim from behind and above the figures
    const t = w.controls.target, c = w.camera.position, dx = c.x - t.x, dz = c.z - t.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, r = Math.max(30, c.distanceTo(t));
    keyLight.color.set(L.key[0]); keyLight.intensity = L.key[1]; keyLight.position.set(t.x + (ux * 0.6 - uz * 0.8) * r, t.y + r * 0.9, t.z + (uz * 0.6 + ux * 0.8) * r); keyLight.target.position.copy(t);
    rimLight.color.set(L.rim[0]); rimLight.intensity = L.rim[1]; rimLight.position.set(t.x - (ux * 0.8 - uz * 0.5) * r, t.y + r * 0.55, t.z - (uz * 0.8 + ux * 0.5) * r); rimLight.target.position.copy(t);
    keyLight.target.updateMatrixWorld(); rimLight.target.updateMatrixWorld();
  };

  /** Move, turn and animate the pieces already standing (no rebuild): `t` is seconds into the beat. */
  const pose = (b: RecapBeat, k: number, t: number, ms: number): void => {
    const pieces = app.recapPieces();
    (b.actors ?? []).forEach((a, n) => {
      const g = pieces.get(`recap-${a.id ?? a.who}`); if (!g) return;
      const { pos, moving } = actorAt(a, k), down = actorDown(a, k), face = actorFacing(a, pos, k);
      g.rotation.order = 'YXZ'; // (turn first, then lean: a lean is always forward or back of the way it faces)
      g.position.x = pos[0]; g.position.z = pos[1];
      const baseY = (g.userData.recapY ??= g.position.y) as number;
      const lift = a.up ?? 0; // (a ledge, a dais, a stair: the feet stand that far above the floor)
      const yaw = down ? (g.userData.recapYaw as number | undefined) ?? face ?? 0 : face ?? 0;
      g.position.y = baseY + lift; g.rotation.set(0, yaw, 0);
      if (down) return;
      g.userData.recapYaw = yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw), phase = n * 0.37;
      // a walker bobs at its step and rolls a little side to side, so it walks rather than glides
      if (moving) { g.position.y += Math.abs(Math.sin(t * 9 + phase)) * 0.35; g.rotation.z = Math.sin(t * 9 + phase) * 0.05; }
      if (a.act === 'spin') g.rotation.y += t * 7;
      else if (a.act === 'hop') g.position.y = baseY + lift + Math.abs(Math.sin(t * 5.5 + phase)) * 1.4;
      else if (a.act === 'shake') { g.position.x += Math.sin(t * 43) * 0.16; g.position.z += Math.cos(t * 37) * 0.16; }
      else if (a.act === 'sway') g.rotation.z = Math.sin(t * 2.2 + phase) * 0.09;
      else if (a.act === 'attack' && !moving) {
        // a lunge at what it faces, a blow, and back on guard: about one swing in every 1.4 seconds
        const c = ((t + phase * 2.3) % 1.4) / 1.4, lunge = c < 0.25 ? Math.sin(c / 0.25 * Math.PI / 2) : c < 0.55 ? Math.cos((c - 0.25) / 0.3 * Math.PI / 2) : 0;
        g.position.x += fx * lunge * 1.8; g.position.z += fz * lunge * 1.8; g.rotation.x = lunge * 0.22;
      } else if (a.act === 'cower') { g.rotation.x = -0.16; g.position.x += Math.sin(t * 31) * 0.06 - fx * 0.4; g.position.z += Math.cos(t * 29) * 0.06 - fz * 0.4; }
      const reel = actorReel(a, k, ms);
      if (reel) { g.position.x -= fx * reel * 1.3; g.position.z -= fz * reel * 1.3; g.rotation.x = -0.4 * reel; g.position.x += Math.sin(t * 60) * 0.12 * reel; }
    });
    app.world.invalidate();
  };

  /** The words under the splash: its line first, then each further line in its turn (a beat's own length shares
   *  them out in proportion to how long each takes to read). */
  const linesAt = (b: RecapBeat, k: number): string => {
    const all = [b.sub ?? '', ...(b.lines ?? [])];
    if (all.length === 1) return all[0];
    const words = (x: string): number => x.trim().split(/\s+/).length;
    const base = beatSeconds({ ...b, lines: undefined }), parts = [base, ...(b.lines ?? []).map((l) => Math.max(3.2, 1.2 + words(l) / 3))];
    const total = parts.reduce((n, x) => n + x, 0); let acc = 0;
    for (let i = 0; i < all.length; i++) { acc += parts[i] / total; if (k < acc) return all[i]; }
    return all[all.length - 1];
  };
  let shown = '';
  const say2 = (text: string): void => {
    if (text === shown) return;
    shown = text; caption.classList.remove('in'); void caption.offsetWidth; caption.textContent = text; caption.hidden = !text; caption.classList.add('in', 'next');
    $('.recap-sub').textContent = text;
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
    if (ok) { const ms = beatSeconds(b) * 1000; tags(b); pose(b, k, k * ms / 1000, ms); }
    return ok;
  };

  const dress = (b: RecapBeat): void => {
    el.dataset.tone = b.tone ?? 'grim';
    for (const k of el.querySelectorAll<HTMLElement>('.recap-kicker')) { k.textContent = b.kicker ?? ''; k.hidden = !b.kicker; }
    for (const s of el.querySelectorAll<HTMLElement>('.recap-splash')) { s.textContent = b.splash; s.dataset.len = b.splash.length > 16 ? 'long' : b.splash.length > 9 ? 'mid' : 'short'; }
    $('.recap-sub').textContent = b.sub ?? ''; caption.textContent = b.sub ?? ''; caption.hidden = !b.sub; caption.classList.remove('next'); shown = b.sub ?? '';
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

  /** The beat as it plays on the open map: walks round the walls, and a camera that neither the walls nor anything
   *  else drawn (a dais, a tree, a post) blocks (core/recapStage.ts). */
  const settle = (b: RecapBeat): RecapBeat => {
    if (!b.actors?.length) return b;
    const walls = app.level.walls ?? [], ws = walkBlockers(walls), y = app.level.elevationFt;
    const actors = b.actors.map((a) => routeActor(a, ws)), routed = { ...b, actors };
    // the solid things drawn near the pieces, once: the pieces themselves and see-through things do not count
    const pts = actors.flatMap((a) => [a.at, ...(a.path ?? []), ...(a.to ? [a.to] : [])]);
    const cx = pts.reduce((n, p) => n + p[0], 0) / pts.length, cz = pts.reduce((n, p) => n + p[1], 0) / pts.length;
    const here = `level:${app.level.id}`, centre = app.toWorld3(cx, y, cz), reach = 140, solid: THREE.Object3D[] = [], sphere = new THREE.Sphere();
    app.world.scene.updateMatrixWorld();
    app.world.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
      // the open level's own things only: the floors above are cut away on screen though still in the scene
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.tokenId || (p.name.startsWith('level:') && p.name !== here)) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.every((x) => x.transparent && x.opacity < 0.6) || mats.every((x) => !x.depthWrite)) return;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      sphere.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
      if (sphere.center.distanceTo(centre) - sphere.radius < reach) solid.push(m);
    });
    const ray = new THREE.Raycaster(), dbg = !!localStorage.getItem('mistlab.recapDebug'), seenHit = new Set<THREE.Object3D>();
    const sight = (v: View, a: RecapActor, p: Vec2): boolean => {
      const e = eyeOf(v), eye = app.toWorld3(e.x, y + e.y, e.z), head = app.toWorld3(p[0], y + (a.up ?? 0) + 4, p[1]);
      const d = eye.distanceTo(head); ray.set(eye, head.clone().sub(eye).normalize()); ray.far = d - 1.5;
      const hit = ray.intersectObjects(solid, false);
      if (hit.length && dbg && !seenHit.has(hit[0].object)) { seenHit.add(hit[0].object); const chain: string[] = []; for (let q: THREE.Object3D | null = hit[0].object; q && chain.length < 5; q = q.parent) chain.push(`${q.type}:${q.name}:${JSON.stringify(q.userData).slice(0, 60)}`); console.log('[recap] hit', hit[0].distance.toFixed(1), 'of', d.toFixed(1), chain.join(' < ')); }
      return hit.length === 0;
    };
    const sw = sightWalls(walls, app.level.ceilingFt ?? DEFAULT_CEILING_FT), where = (a: RecapActor, k: number) => actorAt(a, k).pos;
    const camera = frameBeat(routed, sw, mid, where, sight);
    // for whoever stages a recap: what the camera turned to and how much it shows (localStorage mistlab.recapDebug=1)
    if (localStorage.getItem('mistlab.recapDebug')) console.log('[recap]', b.id, JSON.stringify(b.camera ?? null), '->', JSON.stringify(camera ?? null), 'asked', viewScore(routed, b.camera, sw, mid, where, sight).toFixed(2), 'got', viewScore(routed, camera, sw, mid, where, sight).toFixed(2), 'solid', solid.length);
    return { ...routed, camera };
  };

  const play = async (i: number): Promise<void> => {
    const mine = ++run;
    index = i; say();
    let b = recap.beats[i]; const ms = beatSeconds(b) * 1000;
    music(b, ms);
    // the card slams in and covers the window while the map behind it is made ready
    el.classList.remove('scene'); card.classList.remove('in'); void card.offsetWidth; dress(b); card.classList.add('in');
    const t0 = performance.now();
    const up = await stage(b, 0);
    if (mine !== run) return;
    if (up) b = settle(b);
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
        else if (!busy) pose(b, k, elapsed / 1000, ms);
        say2(linesAt(b, k));
      });
      if (!done) return;
    } else if (!(await hold(Math.max(ms, CARD_MS + 1200), mine, (elapsed) => say2(linesAt(b, elapsed / Math.max(ms, CARD_MS + 1200)))))) return;
    if (i + 1 < recap.beats.length) void play(i + 1); else void finish();
  };

  const finish = async (): Promise<void> => {
    if (over) return;
    over = true; ++run;
    hush(0.6); if (audio) window.setTimeout(() => void audio?.close().catch(() => {}), 900);
    card.classList.remove('in'); el.classList.remove('scene'); el.classList.add('out');
    removeEventListener('keydown', onKey, true); removeEventListener('pointermove', wake);
    unlight();
    await app.endRecap();
    document.body.classList.remove('recap-on');
    el.remove();
    opts.onEnd?.();
  };

  const player: RecapPlayer = {
    stop: () => void finish(),
    next: () => { if (over) return; if (index + 1 < recap.beats.length) void play(index + 1); else void finish(); },
    prev: () => { if (!over) void play(Math.max(0, index - 1)); },
    pause: () => { if (over) return; paused = !paused; el.classList.toggle('paused', paused); say(); if (audio) void (paused ? audio.suspend() : audio.resume()).catch(() => {}); },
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
    else if (r === 'sound') { muted = !muted; localStorage.setItem('mistlab.recapSound', muted ? 'off' : 'on'); if (bus) bus.gain.value = muted ? 0 : 1; ctl.querySelector('[data-r="sound"]')?.classList.toggle('off', muted); }
    else if (r === 'full') { if (document.fullscreenElement) void document.exitFullscreen?.(); else void document.documentElement.requestFullscreen?.().catch(() => {}); }
  });
  void play(index);
  return player;
}
