// Recaps: "previously, at this table", played at the start of a session. A recap is one file the DM keeps outside the
// repo (what happened belongs to the table, not to this public code): a list of beats, each a pulp-cover splash (a
// shouted word, a line of subtext) over a staged moment on one of the maps: who stood where, who moves, who falls, and
// how the camera drifts. Pure: the player (ui/recap.ts) supplies what it knows of the scenes, the creatures and the
// roster, and turns a beat into tokens the app already knows how to draw.
//
// A recap is shown to the players, so everything in it must be something they saw: the file is written from the
// players' side of the session notes, and `lintRecap` checks its words against a list the DM keeps of names and
// secrets that have not come out at the table.
import type { CampaignState, Encounter, Reveal, Sheet, Token } from '../state/campaign';
import type { Vec2 } from './geometry';
import type { CreatureSize } from './units';

/** How a beat is dressed: its colours, its lettering and how the splash arrives. */
export type Tone = 'scary' | 'goofy' | 'cute' | 'grim' | 'heroic';
export const TONES: readonly Tone[] = ['scary', 'goofy', 'cute', 'grim', 'heroic'];

export interface RecapView {
  /** What the camera looks at: a spot in plan feet, or a room's key (its middle). Left out, it is the middle of the
   *  beat's actors (where they start and where they go). */
  at?: Vec2 | string;
  /** How far the eye stands off, feet. Left out, far enough to hold the actors. */
  dist?: number;
  /** The heading the eye stands at, degrees clockwise from the map's north side. */
  az?: number;
  /** How far the eye is tipped from straight down, degrees (0 overhead, 70 low). */
  pitch?: number;
}
/** The camera through a beat: where it starts and, with `to`, where it has drifted by the end. */
export interface RecapCamera extends RecapView { to?: Partial<RecapView> }

/** A little business while a piece stands: a spin, hops, a shake, a sway, an attack (it lunges at what it looks at,
 *  and back, again and again), a cower (it shrinks back, trembling). */
export type ActorAct = 'spin' | 'hop' | 'shake' | 'sway' | 'attack' | 'cower';
export interface RecapActor {
  /** Unique in its beat; left out, it is `who` (with a number when `who` stands twice). */
  id?: string;
  /** A roster sheet's id (a party pack's character, e.g. `pc-tb`) or a creature's id (e.g. `specter`). */
  who: string;
  /** A creature: the name the players know it by. It picks the look that name has, and is shown only with `label`. */
  as?: string;
  /** Show a name tag over the piece (off by default: the splash does the talking). */
  label?: boolean;
  /** Plan feet. */
  at: Vec2;
  /** Where it has gone by the end of its move. */
  to?: Vec2;
  /** The way it goes, when not in a straight line: the points it walks through after `at`, in order (round a corner,
   *  through a door, down a hall). With `to` as well, `to` is the last. It walks at an even pace along them. */
  path?: Vec2[];
  /** When the move runs, as fractions of the beat (default the whole beat). */
  move?: [number, number];
  /** A spot the piece faces (plan feet); left out, it faces the way it moves, or as it was built. */
  look?: Vec2;
  /** Standing at rest (weapons away), in a fight, or down. */
  pose?: 'rest' | 'fight' | 'down';
  /** It goes down this far through the beat (0 to 1). */
  downAt?: number;
  /** It is not there until this far through the beat. */
  appearAt?: number;
  /** It is gone (destroyed, fled out of sight) from this far through the beat. */
  goneAt?: number;
  /** Moments it is struck (fractions of the beat): it reels back from what it faces. */
  hits?: number[];
  /** A little business while it stands: a spin, hops, a shake, a sway. */
  act?: ActorAct;
  size?: CreatureSize;
  /** Feet above the floor, for a piece that stands on a ledge, a dais or a stair (pieces stand on the floor's level otherwise). */
  up?: number;
}

export interface RecapBeat {
  id: string;
  /** The session the moment is from (the player shows it in the corner). */
  session?: number;
  /** The shouted word or two. */
  splash: string;
  /** The line under it: what actually happened. */
  sub?: string;
  /** More of the story, shown in turn after the line, one at a time, like a silent film's title cards. */
  lines?: string[];
  /** A small line over the splash ("Meanwhile...", "Session 1"). */
  kicker?: string;
  tone?: Tone;
  /** How long the beat holds; left out, it follows the length of its words. */
  seconds?: number;
  /** The map the moment is staged on (a scene path under `locations/`); left out, the beat is a card on its own. */
  scene?: string;
  level?: string;
  /** Rooms shown lit and found for the beat (their keys). */
  rooms?: string[];
  /** The hour of the day the sky and the light are set to. */
  hour?: number;
  day?: number;
  actors?: RecapActor[];
  camera?: RecapCamera;
}

export interface Recap { schema: 1; kind: 'recap'; title: string; /** The last session it covers. */ through?: number; beats: RecapBeat[] }
export interface Problem { level: 'error' | 'warning'; beat?: string; text: string }

export interface RecapContext {
  /** Every creature id this build can draw. */
  creatures: Set<string>;
  /** The roster's sheet ids, when known (the checker outside the app does not have them: any `pc-` id passes). */
  sheets?: Set<string>;
  /** Built scenes: their levels and each level's room keys. */
  scenes: Map<string, { levels: { id: string; keys: string[] }[] }>;
}

const isVec = (v: unknown): v is Vec2 => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6);
const frac = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const SIZES = new Set(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']);
const ACTS = new Set(['spin', 'hop', 'shake', 'sway', 'attack', 'cower']);

/** Check a recap against this build. Nothing is lost for a mistake in the staging: a beat whose map or level is not
 *  there plays as a card on its own, an actor that cannot be drawn is left out, and each says so. A beat without a
 *  splash is the only one skipped. */
export function validateRecap(raw: unknown, ctx: RecapContext): { recap: Recap; problems: Problem[] } {
  const problems: Problem[] = [];
  const r = (raw ?? {}) as Record<string, unknown>;
  const recap: Recap = { schema: 1, kind: 'recap', title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'Previously', beats: [] };
  if (r.schema !== 1 || r.kind !== 'recap') { problems.push({ level: 'error', text: 'Not a recap: it needs "schema": 1 and "kind": "recap".' }); return { recap, problems }; }
  if (num(r.through, 0, 999)) recap.through = r.through;
  const seen = new Set<string>();
  (Array.isArray(r.beats) ? r.beats as Record<string, unknown>[] : []).forEach((b, i) => {
    let id = typeof b?.id === 'string' && b.id.trim() ? b.id.trim() : `beat-${i + 1}`;
    const err = (text: string) => problems.push({ level: 'error', beat: id, text }), warn = (text: string) => problems.push({ level: 'warning', beat: id, text });
    if (seen.has(id)) { warn(`The id ${id} is used twice; the second is ${id}-${i + 1}.`); id = `${id}-${i + 1}`; }
    seen.add(id);
    if (typeof b?.splash !== 'string' || !b.splash.trim()) { err('No splash: the beat was skipped.'); return; }
    const beat: RecapBeat = { id, splash: b.splash.trim() };
    if (typeof b.sub === 'string' && b.sub.trim()) beat.sub = b.sub.trim();
    if (typeof b.kicker === 'string' && b.kicker.trim()) beat.kicker = b.kicker.trim();
    if (b.lines !== undefined) { const ls = (Array.isArray(b.lines) ? b.lines as unknown[] : []).filter((l): l is string => typeof l === 'string' && !!l.trim()).map((l) => l.trim()); if (ls.length) beat.lines = ls; else warn('"lines" must be a list of lines of text.'); }
    if (num(b.session, 0, 999)) beat.session = b.session;
    if (b.tone !== undefined) { if (TONES.includes(b.tone as Tone)) beat.tone = b.tone as Tone; else warn(`Tone ${String(b.tone)} is unknown; it plays as grim.`); }
    if (b.seconds !== undefined) { if (num(b.seconds, 1, 60)) beat.seconds = b.seconds; else warn('seconds must be 1 to 60; the beat follows its words instead.'); }
    recap.beats.push(beat);
    if (b.scene === undefined) return;
    const sc = typeof b.scene === 'string' ? ctx.scenes.get(b.scene) : undefined;
    if (!sc) { err(`${String(b.scene)} is not a built map; the beat plays as a card.`); return; }
    const lv = b.level === undefined ? sc.levels[0] : sc.levels.find((l) => l.id === b.level);
    if (!lv) { err(`${String(b.scene)} has no level ${String(b.level)}; the beat plays as a card.`); return; }
    beat.scene = b.scene as string; beat.level = lv.id;
    if (num(b.hour, 0, 24)) beat.hour = b.hour;
    if (num(b.day, -1, 100000)) beat.day = b.day;
    if (b.rooms !== undefined) {
      beat.rooms = (Array.isArray(b.rooms) ? b.rooms as unknown[] : []).filter((k): k is string => (typeof k === 'string' && lv.keys.includes(k)) || (warn(`No room ${String(k)} on ${beat.scene}'s level ${lv.id}; it is left dark.`), false));
    }
    const ids = new Set<string>();
    for (const a of Array.isArray(b.actors) ? b.actors as Record<string, unknown>[] : []) {
      const who = typeof a?.who === 'string' ? a.who : '';
      const known = ctx.creatures.has(who) || (ctx.sheets ? ctx.sheets.has(who) : /^pc-/.test(who));
      if (!known) { err(`${who || 'An actor without "who"'} is neither a creature of this build nor a character on the roster; it is left out.`); continue; }
      if (!isVec(a.at)) { err(`${who}: "at" must be [x, z] in feet; it is left out.`); continue; }
      let aid = typeof a.id === 'string' && a.id ? a.id : who;
      for (let n = 2; ids.has(aid); n++) aid = `${typeof a.id === 'string' && a.id ? a.id : who}-${n}`;
      ids.add(aid);
      const actor: RecapActor = { id: aid, who, at: a.at };
      if (typeof a.as === 'string' && a.as.trim()) actor.as = a.as.trim();
      if (a.label === true) actor.label = true;
      if (a.to !== undefined) { if (isVec(a.to)) actor.to = a.to; else warn(`${who}: "to" must be [x, z] in feet; it stays put.`); }
      if (a.path !== undefined) { if (Array.isArray(a.path) && a.path.length && a.path.every(isVec)) actor.path = a.path as Vec2[]; else warn(`${who}: "path" must be a list of [x, z] points in feet; it goes straight.`); }
      if (a.goneAt !== undefined) { if (frac(a.goneAt)) actor.goneAt = a.goneAt; else warn(`${who}: "goneAt" must be 0 to 1.`); }
      if (a.hits !== undefined) { if (Array.isArray(a.hits) && a.hits.every(frac)) actor.hits = [...a.hits as number[]].sort((x, y) => x - y); else warn(`${who}: "hits" must be fractions of the beat.`); }
      if (a.look !== undefined) { if (isVec(a.look)) actor.look = a.look; else warn(`${who}: "look" must be [x, z] in feet.`); }
      if (a.move !== undefined) { if (Array.isArray(a.move) && a.move.length === 2 && a.move.every(frac) && (a.move[0] as number) < (a.move[1] as number)) actor.move = a.move as [number, number]; else warn(`${who}: "move" must be two fractions of the beat, the first smaller; it moves through the whole beat.`); }
      if (a.pose !== undefined) { if (a.pose === 'rest' || a.pose === 'fight' || a.pose === 'down') actor.pose = a.pose; else warn(`${who}: pose ${String(a.pose)} is unknown; it stands at rest.`); }
      if (a.downAt !== undefined) { if (frac(a.downAt)) actor.downAt = a.downAt; else warn(`${who}: "downAt" must be 0 to 1.`); }
      if (a.appearAt !== undefined) { if (frac(a.appearAt)) actor.appearAt = a.appearAt; else warn(`${who}: "appearAt" must be 0 to 1.`); }
      if (a.act !== undefined) { if (ACTS.has(a.act as string)) actor.act = a.act as ActorAct; else warn(`${who}: act ${String(a.act)} is unknown.`); }
      if (a.up !== undefined) { if (typeof a.up === 'number' && Number.isFinite(a.up) && Math.abs(a.up) <= 40) actor.up = a.up; else warn(`${who}: up must be a number of feet.`); }
      if (a.size !== undefined) { if (SIZES.has(a.size as string)) actor.size = a.size as CreatureSize; else warn(`${who}: size ${String(a.size)} is unknown.`); }
      (beat.actors ??= []).push(actor);
    }
    const c = b.camera as Record<string, unknown> | undefined;
    const view = (v: Record<string, unknown>, whole: boolean): Partial<RecapView> | undefined => {
      const out: Partial<RecapView> = {};
      if (v.at !== undefined) { if (isVec(v.at) || (typeof v.at === 'string' && lv.keys.includes(v.at))) out.at = v.at as Vec2 | string; else { warn(`The camera's "at" is neither [x, z] nor a room of this level; it looks at the actors.`); if (whole && !(beat.actors?.length)) return undefined; } }
      else if (whole && !(beat.actors?.length)) { warn('A camera with no "at" needs actors to look at; the map\'s own view is used.'); return undefined; }
      if (num(v.dist, 8, 6000)) out.dist = v.dist; else if (v.dist !== undefined) warn('The camera\'s "dist" must be 8 to 6000 feet.');
      if (num(v.az, -720, 720)) out.az = v.az; else if (v.az !== undefined) warn('The camera\'s "az" must be degrees.');
      if (num(v.pitch, 0, 80)) out.pitch = v.pitch; else if (v.pitch !== undefined) warn('The camera\'s "pitch" must be 0 (overhead) to 80 degrees.');
      return out;
    };
    if (c && typeof c === 'object') {
      const from = view(c, true) as RecapView | undefined;
      if (from) { beat.camera = from; const to = c.to && typeof c.to === 'object' ? view(c.to as Record<string, unknown>, false) : undefined; if (to && Object.keys(to).length) beat.camera.to = to; }
    }
  });
  if (!recap.beats.length) problems.push({ level: 'error', text: 'The recap has no beats.' });
  return { recap, problems };
}

/** How long a beat holds, seconds: its own, or by its words (time to read the splash and the line twice over). */
export function beatSeconds(b: RecapBeat): number {
  if (b.seconds) return b.seconds;
  const count = (t?: string): number => (t ? t.trim().split(/\s+/).length : 0);
  const first = Math.max(b.scene ? 6 : 4, Math.min(14, 3 + (count(b.kicker) + count(b.splash) + count(b.sub)) * 0.45));
  // each further line gets time to be read at an easy pace (about three words a second, never under three seconds)
  return Math.min(60, first + (b.lines ?? []).reduce((n, l) => n + Math.max(3.2, 1.2 + count(l) / 3), 0));
}

const smooth = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** The points an actor walks through, `at` first. */
export function routeOf(a: RecapActor): Vec2[] { return [a.at, ...(a.path ?? []), ...(a.to ? [a.to] : [])]; }

/** Where an actor stands `k` of the way through its beat (0 to 1), whether it is on the move, and the way it is
 *  heading (radians, as `actorFacing`). It walks its route at an even pace, easing off at the start and the end. */
export function actorAt(a: RecapActor, k: number): { pos: Vec2; moving: boolean; heading?: number } {
  const pts = routeOf(a);
  if (pts.length < 2) return { pos: a.at, moving: false };
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), total = lens.reduce((n, l) => n + l, 0);
  const [m0, m1] = a.move ?? [0, 1], u = clamp01((k - m0) / (m1 - m0));
  // an even walk, with the first and last tenth eased (a straight smoothstep would rush the middle of a long route)
  const e = u < 0.1 ? 5 * u * u / 0.9 : u > 0.9 ? 1 - 5 * (1 - u) * (1 - u) / 0.9 : (u - 0.05) / 0.9;
  let d = e * total, i = 0;
  while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
  const f = lens[i] ? clamp01(d / lens[i]) : 1, p0 = pts[i], p1 = pts[i + 1];
  const heading = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 0.01 ? Math.atan2(p1[0] - p0[0], p1[1] - p0[1]) : undefined;
  return { pos: [p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f], moving: u > 0 && u < 1, heading };
}

/** The way an actor faces, radians about the vertical (0: toward +z, the map's south side), or undefined to stand as
 *  built: toward `look`, else along its move. */
export function actorFacing(a: RecapActor, pos: Vec2, k?: number): number | undefined {
  // on the move it faces the way it walks; standing, it faces what it looks at, else the way it last walked
  if (k !== undefined) { const m = actorAt(a, k); if (m.moving && m.heading !== undefined) return m.heading; }
  if (a.look) { const dx = a.look[0] - pos[0], dz = a.look[1] - pos[1]; if (Math.hypot(dx, dz) >= 0.01) return Math.atan2(dx, dz); }
  const pts = routeOf(a);
  if (pts.length < 2) return undefined;
  const p0 = pts[pts.length - 2], p1 = pts[pts.length - 1], dx = p1[0] - p0[0], dz = p1[1] - p0[1];
  return Math.hypot(dx, dz) < 0.01 ? undefined : Math.atan2(dx, dz);
}

/** How hard an actor is reeling from a blow at `t` seconds into the beat (0 none, 1 the instant it lands). */
export function actorReel(a: RecapActor, k: number, ms: number): number {
  let r = 0;
  for (const h of a.hits ?? []) { const dt = (k - h) * ms / 1000; if (dt >= 0 && dt < 0.45) r = Math.max(r, 1 - dt / 0.45); }
  return r;
}

export const actorDown = (a: RecapActor, k: number): boolean => a.pose === 'down' || (a.downAt !== undefined && k >= a.downAt);
export const actorHere = (a: RecapActor, k: number): boolean => (a.appearAt === undefined || k >= a.appearAt) && (a.goneAt === undefined || k < a.goneAt);

export interface View { target: Vec2; dist: number; az: number; pitch: number }
/** The camera `k` of the way through a beat. `mid` gives a room's middle by its key. What a camera does not say comes
 *  from the actors: it looks at their middle, from far enough to hold them, and left to itself it creeps in and round a
 *  little, so no beat is a still. A beat with neither a place to look at nor actors has no view (the map's own). */
export function cameraAt(b: RecapBeat, k: number, mid: (key: string) => Vec2 | undefined): View | undefined {
  const spot = (at: Vec2 | string | undefined): Vec2 | undefined => (typeof at === 'string' ? mid(at) : at);
  const pts = (b.actors ?? []).flatMap((a) => routeOf(a));
  let centre: Vec2 | undefined, span = 0;
  if (pts.length) {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
    span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  }
  const c = b.camera ?? {};
  const from = spot(c.at) ?? centre; if (!from) return undefined;
  const d0 = c.dist ?? Math.max(30, span * 1.25 + 20), a0 = c.az ?? 25, p0 = c.pitch ?? 52;
  const to = c.to ?? { dist: d0 * 0.85, az: a0 + 14 };
  const t1 = spot(to.at) ?? from, e = smooth(clamp01(k));
  const lerp = (x: number, y: number) => x + (y - x) * e;
  return { target: [lerp(from[0], t1[0]), lerp(from[1], t1[1])], dist: lerp(d0, to.dist ?? d0), az: lerp(a0, to.az ?? a0), pitch: lerp(p0, to.pitch ?? p0) };
}

/** Where the eye stands for a view, in the scene's own feet: `y` up from the floor the target lies on. */
export function eyeOf(v: View): { x: number; y: number; z: number } {
  const az = (v.az * Math.PI) / 180, p = (Math.max(0, Math.min(80, v.pitch)) * Math.PI) / 180;
  // az 0 stands on the map's south side looking north, as the app's own camera does when a map opens
  return { x: v.target[0] + Math.sin(p) * Math.sin(az) * v.dist, y: Math.cos(p) * v.dist, z: v.target[1] + Math.sin(p) * Math.cos(az) * v.dist };
}

/** The tokens, reveals and fight a beat stands on the map `k` of the way through it: what the app draws as it draws
 *  any table. Characters are the roster's own (their miniature and colour); a creature is the players' to see from the
 *  start (a recap shows nothing they did not). Nobody here carries a name the players do not know: a creature's tag is
 *  its `as`, and tags stay off unless asked for. */
export function stageOf(b: RecapBeat, k: number, roster: Sheet[], location: string): Pick<CampaignState, 'tokens' | 'reveals' | 'encounter'> {
  const level = b.level ?? '', tokens: Token[] = [], order: Encounter['order'] = [];
  for (const a of b.actors ?? []) {
    if (!actorHere(a, k)) continue;
    const sheet = roster.find((s) => s.id === a.who), id = `recap-${a.id ?? a.who}`, down = actorDown(a, k);
    tokens.push(sheet
      ? { id, name: sheet.name, location, level, pos: actorAt(a, k).pos, size: a.size ?? sheet.size, darkvisionFt: Math.max(60, sheet.darkvisionFt), color: sheet.color, light: { bright: 30, dim: 60 }, role: 'pc', sheetId: sheet.id, ...(down ? { down } : {}) }
      : { id, name: a.as ?? '', location, level, pos: actorAt(a, k).pos, size: a.size ?? 'medium', darkvisionFt: 0, color: '#8a8f98', role: 'creature', creatureId: a.who, hidden: false, ...(a.as ? { playerName: a.as } : {}), ...(down ? { down } : {}) });
    if (a.pose === 'fight' && !down) order.push({ sheetId: sheet?.id ?? id, tokenId: id, init: 10 });
  }
  const reveals: Reveal[] = (b.rooms ?? []).map((key) => ({ type: 'room', location, key, mode: 'reveal' }));
  const encounter: Encounter | undefined = order.length ? { location, level, round: 1, order, turn: 0, movedFt: 0, partyPos: [0, 0] } : undefined;
  return { tokens, reveals, encounter };
}

/** The moments within a beat at which what stands on the map changes (someone appears or goes down), in order: the
 *  player rebuilds the stage as it passes each, and only moves the pieces in between. */
export function cuesOf(b: RecapBeat): number[] {
  const at = new Set<number>();
  for (const a of b.actors ?? []) { if (a.appearAt) at.add(a.appearAt); if (a.downAt) at.add(a.downAt); if (a.goneAt) at.add(a.goneAt); }
  return [...at].sort((x, y) => x - y);
}

/** Every word the players will read. */
export function wordsOf(r: Recap): { beat: string; text: string }[] {
  return [{ beat: '(title)', text: r.title }, ...r.beats.flatMap((b) => [b.kicker, b.splash, b.sub, ...(b.lines ?? []), ...(b.actors ?? []).filter((a) => a.label).map((a) => a.as)].filter((t): t is string => !!t).map((text) => ({ beat: b.id, text })))];
}

/** Check a recap's words against the DM's own list of what has not come out at the table (names, places, secrets:
 *  one term each). A term found in any line the players would read is a hit; the recap is not shown until it is clean. */
export function lintRecap(r: Recap, deny: string[]): { beat: string; term: string; text: string }[] {
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
  const terms = deny.map((t) => ({ term: t.trim(), n: norm(t) })).filter((t) => t.n.length >= 3);
  const hits: { beat: string; term: string; text: string }[] = [];
  for (const w of wordsOf(r)) { const n = ` ${norm(w.text)} `; for (const t of terms) if (n.includes(` ${t.n} `)) hits.push({ beat: w.beat, term: t.term, text: w.text }); }
  return hits;
}
