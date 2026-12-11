// Staging help for a recap beat on its map, worked out from the map's walls once the map is open: pieces walk round
// walls instead of through them, and the camera stands where the walls do not hide the pieces. The recap file says
// what happens and roughly where to look; this keeps the result readable without hand-tuning every number.
import type { Vec2 } from './geometry';
import { segmentsIntersect } from './geometry';
import type { Wall } from './schema';
import { cameraAt, eyeOf, routeOf, type RecapActor, type RecapBeat, type View } from './recap';

/** How close a walking piece keeps to a wall, feet. */
const CLEAR = 1.1;
/** The routing grid's cell, feet. */
const CELL = 1.25;

const distPointSeg = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const distSegSeg = (p: Vec2, q: Vec2, a: Vec2, b: Vec2): number =>
  segmentsIntersect(p, q, a, b) ? 0 : Math.min(distPointSeg(p, a, b), distPointSeg(q, a, b), distPointSeg(a, p, q), distPointSeg(b, p, q));

interface Seg { a: Vec2; b: Vec2 }
/** What stops a walking piece in a recap: walls and windows. Doors never do (the party opens them), secret ones
 *  included, since a recap only walks the party where it went. */
export function walkBlockers(walls: Wall[]): Seg[] {
  return walls.filter((w) => !w.flags.some((f) => f === 'door' || f === 'secret-door' || f === 'ethereal' || f === 'invisible')).map((w) => ({ a: w.a, b: w.b }));
}

/** A straight walk from p to q that keeps clear of every wall. The ends may stand close to a wall (a piece placed by
 *  hand beside one), so only crossing counts within CLEAR of either end. */
function clear(p: Vec2, q: Vec2, ws: Seg[], loose = false): boolean {
  for (const w of ws) {
    if (segmentsIntersect(p, q, w.a, w.b)) return false;
    if (!loose && distSegSeg(p, q, w.a, w.b) < CLEAR) return false;
  }
  return true;
}

/** The way from p to q round the walls: a grid search, pulled tight. Undefined when there is none near enough. */
export function wayRound(p: Vec2, q: Vec2, ws: Seg[]): Vec2[] | undefined {
  const pad = 30 + Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.5;
  const x0 = Math.min(p[0], q[0]) - pad, z0 = Math.min(p[1], q[1]) - pad;
  const nx = Math.ceil((Math.max(p[0], q[0]) + pad - x0) / CELL) + 1, nz = Math.ceil((Math.max(p[1], q[1]) + pad - z0) / CELL) + 1;
  const near = ws.filter((w) => Math.max(w.a[0], w.b[0]) >= x0 && Math.min(w.a[0], w.b[0]) <= x0 + nx * CELL && Math.max(w.a[1], w.b[1]) >= z0 && Math.min(w.a[1], w.b[1]) <= z0 + nz * CELL);
  const at = (i: number): Vec2 => [x0 + (i % nx) * CELL, z0 + Math.floor(i / nx) * CELL];
  const idx = (v: Vec2): number => Math.round((v[1] - z0) / CELL) * nx + Math.round((v[0] - x0) / CELL);
  const s = idx(p), g = idx(q), n = nx * nz;
  const room = new Uint8Array(n); // 0 unknown, 1 free, 2 too close to a wall
  const free = (i: number): boolean => { if (!room[i]) { const c = at(i); room[i] = near.every((w) => distPointSeg(c, w.a, w.b) >= CLEAR) ? 1 : 2; } return room[i] === 1 || i === s || i === g; };
  const cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), shut = new Uint8Array(n);
  const h = (i: number): number => { const c = at(i); return Math.hypot(c[0] - q[0], c[1] - q[1]); };
  const open: number[] = [s]; cost[s] = 0;
  const f = (i: number): number => cost[i] + h(i);
  while (open.length) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (f(open[k]) < f(open[bi])) bi = k;
    const i = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (i === g) break;
    if (shut[i]) continue; shut[i] = 1;
    const ix = i % nx, iz = Math.floor(i / nx);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const jx = ix + dx, jz = iz + dz; if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jz * nx + jx; if (shut[j] || !free(j)) continue;
      if (!clear(at(i), at(j), near, true)) continue;
      const c = cost[i] + (dx && dz ? Math.SQRT2 : 1) * CELL;
      if (c < cost[j]) { cost[j] = c; from[j] = i; open.push(j); }
    }
  }
  if (from[g] < 0 && g !== s) return undefined;
  const cells: Vec2[] = []; for (let i = g; i >= 0 && i !== s; i = from[i]) cells.unshift(at(i));
  const pts: Vec2[] = [p, ...cells.slice(0, -1), q];
  // pull it tight: from each point, go straight to the farthest one still in clear sight
  const out: Vec2[] = [p];
  for (let i = 0; i < pts.length - 1;) {
    let j = pts.length - 1;
    while (j > i + 1 && !clear(pts[i], pts[j], near, i === 0 || j === pts.length - 1)) j--;
    out.push(pts[j]); i = j;
  }
  return out;
}

/** An actor whose walk crosses a wall gets a way round it: its own points stay, with turns put in between. */
export function routeActor(a: RecapActor, ws: Seg[]): RecapActor {
  const r = routeOf(a); if (r.length < 2) return a;
  const out: Vec2[] = [r[0]]; let changed = false;
  for (let i = 1; i < r.length; i++) {
    const p = r[i - 1], q = r[i];
    if (clear(p, q, ws, true)) { out.push(q); continue; }
    const way = wayRound(p, q, ws);
    if (!way) { out.push(q); continue; }
    out.push(...way.slice(1)); changed = true;
  }
  if (!changed) return a;
  return { ...a, path: out.slice(1, -1), to: out[out.length - 1] };
}

/** Whether a piece's head at `pt` can be seen from the eye of view `v`: no wall between stands taller than the
 *  sightline where it crosses. Heights are feet over the floor. */
export function seen(v: View, pt: Vec2, walls: { a: Vec2; b: Vec2; h: number }[], head = 4.5): boolean {
  const e = eyeOf(v), eye: Vec2 = [e.x, e.z];
  for (const w of walls) {
    if (!segmentsIntersect(eye, pt, w.a, w.b)) continue;
    // where along the sightline it crosses the wall
    const rx = pt[0] - eye[0], rz = pt[1] - eye[1], sx = w.b[0] - w.a[0], sz = w.b[1] - w.a[1], den = rx * sz - rz * sx;
    const t = den ? ((w.a[0] - eye[0]) * sz - (w.a[1] - eye[1]) * sx) / den : 0;
    if (e.y + (head - e.y) * t < w.h) return false;
  }
  return true;
}

/** The walls that hide things from the camera, with their heights. Windows and invisible walls do not. */
export function sightWalls(walls: Wall[], ceilingFt: number): { a: Vec2; b: Vec2; h: number }[] {
  return walls.filter((w) => !w.flags.includes('window') && !w.flags.includes('invisible')).map((w) => ({ a: w.a, b: w.b, h: w.heightFt ?? ceilingFt }));
}

/** A further test of a sightline, from the player: whether anything drawn (a dais, a tree, a post) stands between the
 *  eye of `v` and the piece `a` at `pt`. True when the view is clear. */
export type ClearSight = (v: View, a: RecapActor, pt: Vec2) => boolean;

/** How much of a beat a camera shows: the share of (piece, moment) pairs in clear view, start, middle and end. */
export function viewScore(b: RecapBeat, cam: RecapBeat['camera'], walls: { a: Vec2; b: Vec2; h: number }[], mid: (key: string) => Vec2 | undefined, where: (a: RecapActor, k: number) => Vec2 | undefined, sight?: ClearSight): number {
  const bb: RecapBeat = { ...b, camera: cam }, actors = b.actors ?? [];
  if (!actors.length) return 1;
  let ok = 0, all = 0;
  for (const k of [0.02, 0.5, 0.98]) {
    const v = cameraAt(bb, k, mid); if (!v) return 1;
    for (const a of actors) {
      if ((a.appearAt ?? 0) > k || (a.goneAt ?? 2) <= k) continue; // not on stage at that moment
      const p = where(a, k); if (!p) continue;
      all++; if (seen(v, p, walls) && (!sight || sight(v, a, p))) ok++;
    }
  }
  return all ? ok / all : 1;
}

/** The camera for a beat: its own when that already shows the pieces, otherwise the nearest turn round them (and,
 *  failing that, a steeper look down) that does. The drift the beat asked for is kept. */
export function frameBeat(b: RecapBeat, walls: { a: Vec2; b: Vec2; h: number }[], mid: (key: string) => Vec2 | undefined, where: (a: RecapActor, k: number) => Vec2 | undefined, sight?: ClearSight): RecapBeat['camera'] {
  const c = b.camera ?? {};
  if (viewScore(b, c, walls, mid, where, sight) >= 0.999) return b.camera;
  const v0 = cameraAt(b, 0, mid); if (!v0) return b.camera;
  const a0 = c.az ?? v0.az, p0 = c.pitch ?? v0.pitch, to = c.to ?? {};
  const dAz = (to.az ?? a0 + 14) - a0, dPitch = (to.pitch ?? p0) - p0;
  // every turn and tilt, nearest to what the beat asked for first (pitch counts from straight down, so a steeper look
  // down is a lower pitch); the first that shows everyone wins, else the one that shows most
  const tries: { cam: NonNullable<RecapBeat['camera']>; cost: number }[] = [];
  for (const pitch of [p0, p0 - 8, p0 - 16, p0 - 24].filter((p) => p >= 10)) for (let turn = 0; turn < 360; turn += 15) for (const sign of turn && turn < 180 ? [1, -1] : [1]) {
    const az = a0 + sign * turn;
    tries.push({ cam: { ...c, az, pitch, to: { ...to, az: az + dAz, pitch: Math.max(5, Math.min(80, pitch + dPitch)) } }, cost: turn / 3600 + (p0 - pitch) / 400 });
  }
  tries.sort((x, y) => x.cost - y.cost);
  let best = b.camera, bestScore = -1;
  for (const t of tries) {
    const v = viewScore(b, t.cam, walls, mid, where, sight);
    if (v >= 0.999) return t.cam;
    if (v - t.cost > bestScore + 1e-9) { bestScore = v - t.cost; best = t.cam; }
  }
  return best;
}
