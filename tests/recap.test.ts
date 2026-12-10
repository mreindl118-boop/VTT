// Recaps (core/recap.ts): the file check, a beat's timing, where its actors stand and face, its camera, the tokens it
// stands on the map, and the check of its words against what the players have not been told.
import { describe, expect, it } from 'vitest';
import { actorAt, actorDown, actorFacing, actorHere, actorReel, beatSeconds, cameraAt, cuesOf, eyeOf, lintRecap, stageOf, validateRecap, wordsOf, type RecapBeat, type RecapContext } from '../app/src/core/recap';
import type { Sheet } from '../app/src/state/campaign';

const ctx: RecapContext = {
  creatures: new Set(['specter', 'animated-broom']),
  sheets: new Set(['pc-a', 'pc-b']),
  scenes: new Map([['house', { levels: [{ id: 'f1', keys: ['1', '2'] }, { id: 'attic', keys: ['16'] }] }]]),
};
const sheet = (id: string, name: string): Sheet => ({ id, name, color: '#336699', speedFt: 30, reachFt: 5, rangeFt: 0, initMod: 0, size: 'medium', darkvisionFt: 0, kind: 'pc' });
const roster = [sheet('pc-a', 'Ada'), sheet('pc-b', 'Bo')];
const pack = (beats: unknown[]) => ({ schema: 1, kind: 'recap', title: 'Previously', beats });

describe('validateRecap', () => {
  it('refuses a file that is not a recap', () => {
    const { recap, problems } = validateRecap({ schema: 1, kind: 'party' }, ctx);
    expect(recap.beats).toEqual([]);
    expect(problems[0].level).toBe('error');
  });

  it('keeps a well-formed beat as written', () => {
    const beat = { id: 'b1', session: 1, splash: 'Terror!', sub: 'A broom.', kicker: 'And then', tone: 'goofy', seconds: 7, scene: 'house', level: 'attic', rooms: ['16'], hour: 22,
      actors: [{ who: 'pc-a', at: [1, 2], to: [3, 4], move: [0.1, 0.6], pose: 'fight' }, { who: 'animated-broom', as: 'The broom', label: true, at: [5, 5], act: 'spin', downAt: 0.8 }],
      camera: { at: '16', dist: 40, az: 30, pitch: 50, to: { dist: 30 } } };
    const { recap, problems } = validateRecap(pack([beat]), ctx);
    expect(problems).toEqual([]);
    expect(recap.beats[0]).toMatchObject({ id: 'b1', tone: 'goofy', scene: 'house', level: 'attic', rooms: ['16'], camera: { at: '16', dist: 40, to: { dist: 30 } } });
    expect(recap.beats[0].actors?.map((a) => a.id)).toEqual(['pc-a', 'animated-broom']);
  });

  it('plays a beat as a card when its map or level is not there, and says so', () => {
    const { recap, problems } = validateRecap(pack([{ id: 'x', splash: 'Lost', scene: 'nowhere', actors: [{ who: 'pc-a', at: [0, 0] }] }, { id: 'y', splash: 'Up', scene: 'house', level: 'cellar' }]), ctx);
    expect(recap.beats.map((b) => b.scene)).toEqual([undefined, undefined]);
    expect(recap.beats[0].actors).toBeUndefined();
    expect(problems.map((p) => p.level)).toEqual(['error', 'error']);
  });

  it('leaves out an actor it cannot draw, a room that is not on the level and a camera it cannot aim, keeping the beat', () => {
    const { recap, problems } = validateRecap(pack([{ id: 'b', splash: 'Hm', scene: 'house', rooms: ['1', '99'],
      actors: [{ who: 'dragon', at: [0, 0] }, { who: 'pc-b', at: 'here' }, { who: 'specter', at: [1, 1], pose: 'flying', act: 'juggle' }], camera: { at: '99', az: 40 } }]), ctx);
    const b = recap.beats[0];
    expect(b.scene).toBe('house');
    expect(b.level).toBe('f1'); // the first level when none is named
    expect(b.rooms).toEqual(['1']);
    expect(b.actors).toEqual([{ id: 'specter', who: 'specter', at: [1, 1] }]);
    expect(b.camera).toEqual({ az: 40 }); // it looks at the actors instead
    expect(problems.filter((p) => p.level === 'error')).toHaveLength(2);
  });

  it('skips only a beat with no splash, and numbers a repeated id and a repeated actor', () => {
    const { recap, problems } = validateRecap(pack([{ id: 'a', splash: '' }, { id: 'b', splash: 'One' }, { id: 'b', splash: 'Two', scene: 'house', actors: [{ who: 'specter', at: [0, 0] }, { who: 'specter', at: [5, 0] }] }]), ctx);
    expect(recap.beats.map((b) => b.id)).toEqual(['b', 'b-3']);
    expect(recap.beats[1].actors?.map((a) => a.id)).toEqual(['specter', 'specter-2']);
    expect(problems.some((p) => p.level === 'error' && p.beat === 'a')).toBe(true);
  });

  it('takes any pc- id as a character when the roster is not known (the checker outside the app)', () => {
    const { recap } = validateRecap(pack([{ splash: 'Hi', scene: 'house', actors: [{ who: 'pc-zz', at: [0, 0] }, { who: 'npc-zz', at: [0, 0] }] }]), { ...ctx, sheets: undefined });
    expect(recap.beats[0].actors?.map((a) => a.who)).toEqual(['pc-zz']);
  });
});

describe('a beat in time', () => {
  const beat: RecapBeat = { id: 'b', splash: 'Go', scene: 'house', level: 'f1', rooms: ['1'],
    actors: [{ id: 'a', who: 'pc-a', at: [0, 0], to: [10, 0], move: [0.2, 0.7], pose: 'fight' }, { id: 'ghost', who: 'specter', as: 'The pale lady', at: [4, 4], appearAt: 0.5 }, { id: 'b', who: 'pc-b', at: [2, 2], downAt: 0.6, pose: 'fight', look: [2, 12] }] };

  it('holds by its own seconds, or by the length of its words within bounds', () => {
    expect(beatSeconds({ id: 'x', splash: 'Hi', seconds: 9 })).toBe(9);
    expect(beatSeconds({ id: 'x', splash: 'Hi' })).toBe(4);
    expect(beatSeconds({ id: 'x', splash: 'Hi', scene: 'house' })).toBe(6);
    expect(beatSeconds({ id: 'x', splash: 'Hi', sub: Array(60).fill('word').join(' ') })).toBe(14);
  });

  it('moves an actor only inside its move, easing in and out', () => {
    const a = beat.actors![0];
    expect(actorAt(a, 0.1)).toMatchObject({ pos: [0, 0], moving: false });
    expect(actorAt(a, 0.45).pos[0]).toBeCloseTo(5);
    expect(actorAt(a, 0.45).moving).toBe(true);
    expect(actorAt(a, 0.9)).toMatchObject({ pos: [10, 0], moving: false });
  });

  it('walks a path through its points at an even pace, facing the way it goes', () => {
    const a = { who: 'pc-a', at: [0, 0] as [number, number], path: [[10, 0]] as [number, number][], to: [10, 10] as [number, number] };
    expect(actorAt(a, 0.5).pos[0]).toBeCloseTo(10); expect(actorAt(a, 0.5).pos[1]).toBeCloseTo(0);
    expect(actorAt(a, 0.3).pos[1]).toBe(0);
    expect(actorFacing(a, actorAt(a, 0.3).pos, 0.3)).toBeCloseTo(Math.PI / 2); // along +x
    expect(actorFacing(a, actorAt(a, 0.7).pos, 0.7)).toBeCloseTo(0); // then along +z
    expect(actorFacing(a, [10, 10], 1)).toBeCloseTo(0); // standing at the end: the way it last walked
    expect(actorAt(a, 1).pos).toEqual([10, 10]);
  });

  it('reels from a blow for a moment, and is gone when it is gone', () => {
    const a = { who: 'specter', at: [0, 0] as [number, number], hits: [0.5], goneAt: 0.8 };
    expect(actorReel(a, 0.49, 10000)).toBe(0);
    expect(actorReel(a, 0.5, 10000)).toBeCloseTo(1);
    expect(actorReel(a, 0.52, 10000)).toBeGreaterThan(0);
    expect(actorReel(a, 0.6, 10000)).toBe(0);
    expect(actorHere(a, 0.79)).toBe(true); expect(actorHere(a, 0.8)).toBe(false);
  });

  it('gives each further line of the story time to be read, and lints it', () => {
    const b: RecapBeat = { id: 'x', splash: 'Hi', scene: 'house', lines: ['One two three four five six', 'Seven'] };
    expect(beatSeconds(b)).toBeCloseTo(6 + 3.2 + 3.2);
    expect(lintRecap({ schema: 1, kind: 'recap', title: 't', beats: [b] }, ['seven'])).toHaveLength(1);
  });

  it('faces an actor along its move, or at what it looks at, or leaves it as built', () => {
    expect(actorFacing(beat.actors![0], [3, 0])).toBeCloseTo(Math.PI / 2); // toward +x
    expect(actorFacing(beat.actors![2], [2, 2])).toBeCloseTo(0); // toward +z
    expect(actorFacing(beat.actors![1], [4, 4])).toBeUndefined();
  });

  it('knows who is there and who is down, and when the stage has to be rebuilt', () => {
    expect(actorHere(beat.actors![1], 0.4)).toBe(false);
    expect(actorHere(beat.actors![1], 0.5)).toBe(true);
    expect(actorDown(beat.actors![2], 0.59)).toBe(false);
    expect(actorDown(beat.actors![2], 0.6)).toBe(true);
    expect(cuesOf(beat)).toEqual([0.5, 0.6]);
  });

  it('stands the beat on the map as tokens: characters as themselves, creatures in plain sight, fighters in the fight', () => {
    const early = stageOf(beat, 0, roster, 'loc');
    expect(early.tokens.map((t) => t.id)).toEqual(['recap-a', 'recap-b']);
    expect(early.tokens[0]).toMatchObject({ role: 'pc', sheetId: 'pc-a', name: 'Ada', location: 'loc', level: 'f1', pos: [0, 0] });
    expect(early.encounter?.order.map((c) => c.tokenId)).toEqual(['recap-a', 'recap-b']);
    expect(early.reveals).toEqual([{ type: 'room', location: 'loc', key: '1', mode: 'reveal' }]);
    const late = stageOf(beat, 0.8, roster, 'loc');
    expect(late.tokens.map((t) => t.id)).toEqual(['recap-a', 'recap-ghost', 'recap-b']);
    expect(late.tokens[1]).toMatchObject({ role: 'creature', creatureId: 'specter', hidden: false, playerName: 'The pale lady', name: 'The pale lady' });
    expect(late.tokens[2].down).toBe(true);
    expect(late.encounter?.order.map((c) => c.tokenId)).toEqual(['recap-a']); // the fallen leave the fight
  });

  it('never gives a creature a name the recap did not write for the players', () => {
    const s = stageOf({ id: 'x', splash: 'Boo', scene: 'house', level: 'f1', actors: [{ who: 'specter', at: [0, 0] }] }, 0, roster, 'loc');
    expect(s.tokens[0].name).toBe('');
    expect(s.tokens[0].playerName).toBeUndefined();
  });
});

describe('the camera', () => {
  const mid = (k: string) => (k === '16' ? [10, 20] as [number, number] : undefined);
  it('drifts from its start to its end, by room key or by spot', () => {
    const b: RecapBeat = { id: 'b', splash: 'x', camera: { at: '16', dist: 40, az: 0, pitch: 50, to: { at: [20, 20], dist: 20, az: 90 } } };
    expect(cameraAt(b, 0, mid)).toEqual({ target: [10, 20], dist: 40, az: 0, pitch: 50 });
    expect(cameraAt(b, 1, mid)).toEqual({ target: [20, 20], dist: 20, az: 90, pitch: 50 });
    const half = cameraAt(b, 0.5, mid)!;
    expect(half.target[0]).toBeCloseTo(15); expect(half.dist).toBeCloseTo(30); expect(half.az).toBeCloseTo(45);
  });

  it('creeps in and round a little when it is given no end, so no beat is a still', () => {
    const b: RecapBeat = { id: 'b', splash: 'x', camera: { at: [0, 0], dist: 50, az: 10 } };
    expect(cameraAt(b, 1, mid)).toMatchObject({ dist: 42.5, az: 24 });
  });

  it('takes from the actors what it does not say: their middle, and far enough to hold them', () => {
    const b: RecapBeat = { id: 'b', splash: 'x', actors: [{ who: 'pc-a', at: [0, 0], to: [20, 0] }, { who: 'pc-b', at: [10, 10] }] };
    expect(cameraAt(b, 0, mid)!.target).toEqual([10, 5]);
    expect(cameraAt(b, 0, mid)!.dist).toBeCloseTo(Math.hypot(20, 10) * 1.25 + 20);
    expect(cameraAt({ ...b, camera: { az: 90, pitch: 30 } }, 0, mid)).toMatchObject({ target: [10, 5], az: 90, pitch: 30 });
    expect(cameraAt({ ...b, camera: { at: 'gone', dist: 33 } }, 0, mid)).toMatchObject({ target: [10, 5], dist: 33 }); // a room that is not there
    expect(cameraAt({ id: 'c', splash: 'x' }, 0, mid)).toBeUndefined();
    expect(cameraAt({ id: 'c', splash: 'x', camera: { at: 'gone' } }, 0, mid)).toBeUndefined();
  });

  it('stands the eye off by the distance: overhead at pitch 0, south of the target at az 0', () => {
    const over = eyeOf({ target: [5, 5], dist: 30, az: 0, pitch: 0 });
    expect(over.x).toBeCloseTo(5); expect(over.y).toBeCloseTo(30); expect(over.z).toBeCloseTo(5);
    const low = eyeOf({ target: [0, 0], dist: 10, az: 0, pitch: 60 });
    expect(low.x).toBeCloseTo(0); expect(low.z).toBeGreaterThan(8); expect(low.y).toBeCloseTo(5);
    const east = eyeOf({ target: [0, 0], dist: 10, az: 90, pitch: 60 });
    expect(east.x).toBeGreaterThan(8); expect(east.z).toBeCloseTo(0);
  });
});

describe('what the players will read', () => {
  const { recap } = validateRecap(pack([
    { id: 'a', splash: 'Terror!', sub: 'The party is struck by a broom.', kicker: 'And then' },
    { id: 'b', splash: 'A voice', sub: 'Something under the church is hungry.', scene: 'house', actors: [{ who: 'specter', as: 'Doru', at: [0, 0] }, { who: 'specter', as: 'The pale lady', label: true, at: [1, 1] }] },
  ]), ctx);

  it('is the title, every kicker, splash and line, and the tags that are shown', () => {
    const words = wordsOf(recap).map((w) => w.text);
    expect(words).toContain('Previously'); expect(words).toContain('And then'); expect(words).toContain('The pale lady');
    expect(words).not.toContain('Doru'); // an alias that picks a look but is never shown
  });

  it('finds a term the players have not been told, whole words only, whatever its case or punctuation', () => {
    expect(lintRecap(recap, ['Doru', 'vampire spawn'])).toEqual([]);
    expect(lintRecap(recap, ['the Pale  Lady'])).toEqual([{ beat: 'b', term: 'the Pale  Lady', text: 'The pale lady' }]);
    expect(lintRecap(recap, ['room'])).toEqual([]); // not inside "broom"
    expect(lintRecap(recap, ['broom', 'CHURCH']).map((h) => h.beat)).toEqual(['a', 'b']);
    expect(lintRecap(recap, ['a', 'is'])).toEqual([]); // terms under three letters are not terms
  });

  it('keeps a piece\'s lift and refuses one that is not a number of feet', () => {
    const ok = validateRecap(pack([{ id: 'a', splash: 'Up!', scene: 'house', actors: [{ who: 'pc-a', at: [0, 0], up: 5 }] }]), ctx);
    expect(ok.recap.beats[0].actors?.[0].up).toBe(5);
    const bad = validateRecap(pack([{ id: 'a', splash: 'Up!', scene: 'house', actors: [{ who: 'pc-a', at: [0, 0], up: 'high' }] }]), ctx);
    expect(bad.recap.beats[0].actors?.[0].up).toBeUndefined();
    expect(bad.problems.map((x) => x.text).join(' ')).toMatch(/up must be/);
  });
});
