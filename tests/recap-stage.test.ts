import { describe, expect, it } from 'vitest';
import { segmentsIntersect, type Vec2 } from '../app/src/core/geometry';
import { actorAt, cameraAt, type RecapBeat } from '../app/src/core/recap';
import { frameBeat, routeActor, seen, sightWalls, viewScore, walkBlockers, wayRound } from '../app/src/core/recapStage';
import type { Wall } from '../app/src/core/schema';

const wall = (id: string, a: Vec2, b: Vec2, flags: Wall['flags'] = [], heightFt?: number): Wall => ({ id, a, b, flags, heightFt });
const crosses = (pts: Vec2[], w: { a: Vec2; b: Vec2 }): boolean => pts.slice(1).some((p, i) => segmentsIntersect(pts[i], p, w.a, w.b));

describe('recap staging: walking round walls', () => {
  // a wall across the middle with a gap (a doorway) at its north end
  const walls = [wall('w1', [10, -20], [10, 6]), wall('door', [10, 6], [10, 10], ['door'])];
  it('finds a way through the doorway instead of through the wall', () => {
    const ws = walkBlockers(walls);
    expect(ws).toHaveLength(1); // a door never stops a recap's walk
    const way = wayRound([0, 0], [20, 0], ws)!;
    expect(way[0]).toEqual([0, 0]); expect(way[way.length - 1]).toEqual([20, 0]);
    expect(crosses(way, ws[0])).toBe(false);
    expect(way.length).toBeLessThan(6); // pulled tight, not a staircase of cells
  });
  it('keeps an actor that walks clear as it was, and gives one that would cross a wall turns between its own points', () => {
    const ws = walkBlockers(walls);
    const clear = { who: 'pc-vk', at: [0, 0] as Vec2, to: [0, 10] as Vec2 };
    expect(routeActor(clear, ws)).toBe(clear);
    const blocked = routeActor({ who: 'pc-vk', at: [0, 0], to: [20, 0] }, ws);
    expect(blocked.to).toEqual([20, 0]);
    expect(crosses([blocked.at, ...(blocked.path ?? []), blocked.to!], ws[0])).toBe(false);
    // and halfway along it is somewhere north of the wall's end, going round
    expect(actorAt(blocked, 0.5).pos[1]).toBeGreaterThan(4);
  });
});

describe('recap staging: a camera the walls do not block', () => {
  // a pair of figures just south (+z) of a tall east-west wall
  const tall = sightWalls([wall('n', [-30, -4], [30, -4]), wall('glass', [-30, 4], [30, 4], ['window'])], 10);
  const beat: RecapBeat = { id: 'b', splash: 'x', scene: 'test', actors: [{ who: 'pc-vk', at: [-2, 0] }, { who: 'pc-rw', at: [2, 0] }], camera: { az: 180, pitch: 55, dist: 30, to: { az: 190 } } };
  const mid = () => undefined, where = (a: NonNullable<RecapBeat['actors']>[number], k: number) => actorAt(a, k).pos;
  it('says a view from behind the wall is blocked unless it looks down over it, and one from the open side is not', () => {
    expect(tall).toHaveLength(1); // windows hide nothing
    const behind = cameraAt(beat, 0, mid)!; // az 180 stands on the north side (-z), behind the wall
    expect(seen(behind, [0, 0], tall)).toBe(false);
    expect(seen({ ...behind, az: 0 }, [0, 0], tall)).toBe(true);
    expect(seen({ ...behind, pitch: 70 }, [0, 0], tall)).toBe(false); // low and level: the wall is in the way
    expect(seen({ ...behind, pitch: 5 }, [0, 0], tall)).toBe(true); // looking nearly straight down: over it
  });
  it('turns the camera to the nearest clear view and keeps the drift asked for', () => {
    expect(viewScore(beat, beat.camera, tall, mid, where)).toBeLessThan(1);
    const cam = frameBeat(beat, tall, mid, where)!;
    expect(viewScore(beat, cam, tall, mid, where)).toBe(1);
    expect((cam.to!.az! - cam.az!)).toBeCloseTo(10);
  });
  it('leaves a camera that already shows everyone alone', () => {
    const open = { ...beat, camera: { az: 0, pitch: 55, dist: 30 } };
    expect(frameBeat(open, tall, mid, where)).toBe(open.camera);
  });
});
