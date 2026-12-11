// The recap's sound: a picture-house pianist on an old upright tack piano. Each beat gets a short sting as its
// splash lands and then a tune by its tone, picked up where that tune last stopped, the way an accompanist
// follows the screen. The tunes are public-domain compositions (the composers died over a century ago), set here
// by hand in a simple two-hand arrangement:
//   goofy, funny   Scott Joplin, The Entertainer (1902)
//   scary          Edvard Grieg, In the Hall of the Mountain King (1875), a little faster and higher each return;
//                  its sting is the opening of J. S. Bach's Toccata in D minor
//   grim           Frederic Chopin, the Funeral March from the Sonata in B flat minor (1839)
//   heroic, pulp   Gioachino Rossini, the finale of the William Tell overture (1829)
//   cute           Johannes Brahms, the Cradle Song, Op. 49 No. 4 (1868)
// No recording is used: the piano is made here from oscillators and noise, so there is no sound file to license or
// load. It is written against BaseAudioContext, so the same score plays live (an AudioContext, a beat at a time)
// and renders to a buffer (an OfflineAudioContext, for a video's soundtrack).
import type { Tone } from '../core/recap';

type Ctx = BaseAudioContext;
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "C#4" as a MIDI number. */
export function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name); if (!m) throw new Error(`not a note: ${name}`);
  return SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

interface Hit { t: number; midi: number; dur: number; vel: number }
type Left = 'oompah' | 'waltz' | 'creep' | 'toll';
interface Tune { bpm: number; bar: number; melody: string; chords: string; left: Left; double?: number }

const ENTERTAINER_A = 'E4:.25 C5:.5 E4:.25 C5:.5 E4:.25 C5:1.5';
const ENTERTAINER_3 = 'E5:.25 C5:.25 D5:.25 E5:.5 B4:.25 D5:.5';
const ENTERTAINER_13 = 'E5:.25 C5:.25 D5:.25 E5:.5 C5:.25 D5:.25 C5:.25';
const TELL_1 = 'B3:.25 B3:.25 B3:.5 B3:.25 B3:.25 B3:.5 B3:.25 B3:.25 E4:.5 F#4:.5 G#4:.5';
const KING_A = 'B2:.5 C#3:.5 D3:.5 E3:.5 F#3:.5 D3:.5 F#3:1 F3:.5 C#3:.5 F3:1 E3:.5 C3:.5 E3:1 B2:.5 C#3:.5 D3:.5 E3:.5 F#3:.5 D3:.5 F#3:.5 B3:.5 A3:.5 F#3:.5 D3:.5 F#3:.5 A3:2';
const KING_B = 'F#3:.5 G#3:.5 A#3:.5 B3:.5 C#4:.5 A#3:.5 C#4:1 D4:.5 A#3:.5 D4:1 C#4:.5 A#3:.5 C#4:1 F#3:.5 G#3:.5 A#3:.5 B3:.5 C#4:.5 A#3:.5 C#4:1 D4:.5 A#3:.5 D4:1 C#4:2';
const MARCH_1 = 'Bb3:1 Bb3:.75 Bb3:.25 Bb3:2 Db4:.75 C4:.25 C4:.75 Bb3:.25 Bb3:.75 A3:.25 Bb3:1';
const TUNES: Record<string, Tune> = {
  entertainer: { bpm: 80, bar: 2, left: 'oompah', double: 12,
    melody: [ENTERTAINER_A, 'C5:.25 D5:.25 D#5:.25', ENTERTAINER_3, 'C5:1.5 D4:.25 D#4:.25',
      ENTERTAINER_A, 'A4:.25 G4:.25 F#4:.25', 'A4:.25 C5:.25 E5:.5 D5:.25 C5:.25 A4:.5', 'D5:1.5 D4:.25 D#4:.25',
      ENTERTAINER_A, 'C5:.25 D5:.25 D#5:.25', ENTERTAINER_3, 'C5:1.5 C5:.25 D5:.25',
      ENTERTAINER_13, ENTERTAINER_13, ENTERTAINER_3, 'C5:1.5 D4:.25 D#4:.25'].join(' '),
    chords: 'C C C,G7 C C C D7 G7 C C C,G7 C,C7 C,C7 F,Fm C,G7 C' },
  king: { bpm: 108, bar: 4, left: 'creep', melody: [KING_A, KING_A, KING_B, KING_B].join(' '), chords: 'Bm Bm Bm Bm Bm Bm Bm Bm F# F# F# F# F# F# F# F#' },
  march: { bpm: 54, bar: 4, left: 'toll', double: -12,
    melody: [MARCH_1, MARCH_1, 'Db4:1 Db4:.75 Db4:.25 Db4:2 F4:.75 Eb4:.25 Eb4:.75 Db4:.25 Db4:.75 C4:.25 Db4:1', MARCH_1].join(' '),
    chords: 'Bbm,Gb Bbm,Gb Bbm,Gb Bbm,Gb Db,Gb Db,Ab Bbm,Gb Bbm,Gb' },
  tell: { bpm: 144, bar: 2, left: 'oompah', double: 12,
    melody: [TELL_1, 'B3:.25 B3:.25 B3:.5 B3:.25 B3:.25 E4:.5 G#4:.5 F#4:.5 D#4:.5 B3:.5', TELL_1, 'B3:.25 B3:.25 B3:.5 B3:.25 B3:.25 E4:.5 G#4:.5 F#4:.5 E4:1'].join(' '),
    chords: 'E E E,B7 E E E E,B7 E' },
  lullaby: { bpm: 88, bar: 3, left: 'waltz',
    melody: 'G5:2 E5:.5 E5:.5 G5:2 E5:.5 G5:.5 C6:1 B5:1.5 A5:.5 A5:1 G5:1 D5:.5 E5:.5 F5:1 D5:1 D5:.5 E5:.5 F5:2 D5:.5 F5:.5 B5:.5 A5:.5 G5:1 B5:1 C6:2 E5:.5 E5:.5',
    chords: 'C C C G7 G7 G7 G7 C' },
};
const TUNE_OF: Record<string, string> = { goofy: 'entertainer', funny: 'entertainer', scary: 'king', grim: 'march', heroic: 'tell', pulp: 'tell', cute: 'lullaby' };

/** A chord name ("Bbm", "G7", "F#") as its root's pitch class and the pitch classes of its notes. */
function chordOf(name: string): { root: number; notes: number[] } {
  const m = /^([A-G][#b]?)(m|7|dim)?$/.exec(name); if (!m) throw new Error(`not a chord: ${name}`);
  const root = midiOf(`${m[1]}0`) % 12, steps = m[2] === 'm' ? [0, 3, 7] : m[2] === '7' ? [0, 4, 7, 10] : m[2] === 'dim' ? [0, 3, 6] : [0, 4, 7];
  return { root, notes: steps.map((s) => (root + s) % 12) };
}
/** A pitch class at or above a floor. */
const above = (pc: number, floor: number): number => floor + ((pc - floor) % 12 + 12) % 12;

const scoreOf = new Map<string, { hits: Hit[]; beats: number }>();
/** One pass of a tune as timed notes (times and lengths in beats). */
export function score(id: string): { hits: Hit[]; beats: number; tune: Tune } {
  const tune = TUNES[id]; let s = scoreOf.get(id);
  if (!s) {
    const hits: Hit[] = []; let t = 0;
    for (const tok of tune.melody.split(/\s+/)) {
      const [n, d] = tok.split(':'), dur = Number(d);
      if (n !== 'r') { const midi = midiOf(n); hits.push({ t, midi, dur, vel: t % tune.bar === 0 ? 1 : 0.86 }); if (tune.double) hits.push({ t, midi: midi + tune.double, dur, vel: 0.5 }); }
      t += dur;
    }
    const bars = tune.chords.split(/\s+/);
    bars.forEach((spec, b) => {
      const parts = spec.split(','), t0 = b * tune.bar;
      const at = (beat: number): { root: number; notes: number[] } => chordOf(parts[Math.min(parts.length - 1, Math.floor(beat / tune.bar * parts.length))]);
      const chord = (beat: number, dur: number, vel: number): void => { for (const pc of at(beat).notes) hits.push({ t: t0 + beat, midi: above(pc, 55), dur, vel }); };
      const bass = (beat: number, dur: number, vel: number, fifth = false): void => { const c = at(beat), m = above(fifth ? (c.root + 7) % 12 : c.root, 36); hits.push({ t: t0 + beat, midi: m, dur, vel }, { t: t0 + beat, midi: m - 12, dur, vel: vel * 0.7 }); };
      if (tune.left === 'oompah') for (let k = 0; k < tune.bar * 2; k++) { if (k % 2 === 0) bass(k / 2, 0.45, 0.8, k % 4 === 2 && parts.length === 1); else chord(k / 2, 0.3, 0.5); }
      else if (tune.left === 'waltz') { bass(0, 1, 0.6); chord(1, 0.6, 0.34); chord(2, 0.6, 0.3); }
      else if (tune.left === 'creep') for (let k = 0; k < tune.bar; k++) { if (k % 2 === 0) bass(k, 0.3, 0.75, k === 2); else chord(k, 0.22, 0.42); }
      else for (let k = 0; k < tune.bar; k += 2) { bass(k, 1.9, 0.9); chord(k, 1.9, 0.45); }
    });
    if (Math.abs(t - bars.length * tune.bar) > 1e-6) throw new Error(`${id}: the melody is ${t} beats, the chords ${bars.length * tune.bar}`);
    s = { hits: hits.sort((a, b) => a.t - b.t), beats: t }; scoreOf.set(id, s);
  }
  return { ...s, tune };
}

const noiseOf = new WeakMap<Ctx, AudioBuffer>(), waveOf = new WeakMap<Ctx, PeriodicWave>();
function noise(ctx: Ctx): AudioBuffer {
  let b = noiseOf.get(ctx);
  if (!b) { b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = b.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; } noiseOf.set(ctx, b); }
  return b;
}
/** The string's tone: bright, with the hard edge a tack on the hammer gives it. */
function wave(ctx: Ctx): PeriodicWave {
  let w = waveOf.get(ctx);
  if (!w) { const n = 24, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) im[k] = (k % 2 ? 1 : 0.8) / k ** 0.75; w = ctx.createPeriodicWave(re, im); waveOf.set(ctx, w); }
  return w;
}
/** One struck key: two strings a little out of tune with each other (and each key a little out with the rest, as
 *  on an upright nobody has tuned), a filter that closes as the note rings, and the tack's click. */
function key(ctx: Ctx, out: AudioNode, midi: number, at: number, dur: number, vel: number): void {
  const f = hz(midi), ring = Math.min(3.2, 0.5 + 2.6 * 2 ** ((60 - midi) / 24)), hold = Math.max(0.09, dur), end = at + Math.min(ring, hold + 0.28);
  const g = ctx.createGain(), lp = ctx.createBiquadFilter(), off = ((midi * 37) % 11 - 5) * 1.3, peak = 0.16 * vel * Math.min(1.25, 2 ** ((60 - midi) / 40));
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(11000, f * 14), at); lp.frequency.exponentialRampToValueAtTime(Math.max(500, f * 2.5), at + ring * 0.5);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + 0.003); g.gain.exponentialRampToValueAtTime(peak * 0.42, at + 0.09);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.42 * Math.exp(-3 * hold / ring)), at + hold); g.gain.exponentialRampToValueAtTime(0.0001, end);
  for (const cents of [-7, 8]) { const o = ctx.createOscillator(); o.setPeriodicWave(wave(ctx)); o.frequency.value = f; o.detune.value = cents + off; o.connect(lp); o.start(at); o.stop(end + 0.02); }
  lp.connect(g).connect(out);
  const click = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), cg = ctx.createGain(); click.buffer = noise(ctx); bp.type = 'bandpass'; bp.frequency.value = Math.min(7000, 1800 + f * 2); bp.Q.value = 1.2;
  cg.gain.setValueAtTime(peak * 0.9, at); cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.022); click.connect(bp).connect(cg).connect(out); click.start(at, (midi % 9) / 10, 0.03);
}

/** The sting as a beat's splash lands: a few seconds of the pianist reacting, in seconds from `at`. */
function sting(ctx: Ctx, out: AudioNode, tone: string, at: number): number {
  const play = (names: string, t: number, dur: number, vel = 1): void => { for (const n of names.split(' ')) key(ctx, out, midiOf(n), at + t, dur, vel); };
  if (tone === 'scary') { play('A4 A5', 0, 0.16); play('G4 G5', 0.16, 0.16); play('A4 A5', 0.32, 1.1); play('D2 D3', 0.32, 1.4, 0.7); return 1.7; }
  if (tone === 'grim') { play('Bb1 Bb2 F3 Bb3 Db4', 0, 2.2, 0.9); return 1.6; }
  if (tone === 'cute') { ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => play(n, i * 0.09, 0.8, 0.6)); return 1.0; }
  if (tone === 'heroic' || tone === 'pulp') { play('E2 E3', 0, 0.9, 0.9); play('B3 E4 G#4', 0, 0.16, 0.8); play('B3 E4 G#4', 0.2, 0.16, 0.8); play('E4 G#4 B4 E5', 0.4, 0.9, 1); return 1.2; }
  for (let i = 0; i < 15; i++) key(ctx, out, 60 + Math.round(i * 12 / 7), at + i * 0.028, 0.1, 0.5); // a run up the white keys, more or less
  play('C3 G3 E4 G4 C5 C6', 0.45, 0.5, 0.9); return 1.1;
}

/** Where a recap's sound goes: the small, boxy voice of an upright in a hall, then the speakers. */
export function soundBus(ctx: Ctx, volume = 0.7): GainNode {
  const input = ctx.createGain(), hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), box = ctx.createBiquadFilter(), master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), hall = ctx.createConvolver(), send = ctx.createGain();
  hp.type = 'highpass'; hp.frequency.value = 95; lp.type = 'lowpass'; lp.frequency.value = 6200; box.type = 'peaking'; box.frequency.value = 900; box.Q.value = 0.8; box.gain.value = 4;
  const len = Math.floor(ctx.sampleRate * 1.3), ir = ctx.createBuffer(2, len, ctx.sampleRate); let s = 31;
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = (s / 2147483648 - 1) * (1 - i / len) ** 4; } }
  hall.buffer = ir; send.gain.value = 0.16; master.gain.value = volume; comp.threshold.value = -12; comp.ratio.value = 5;
  input.connect(hp).connect(box).connect(lp); lp.connect(master); lp.connect(send).connect(hall).connect(master); master.connect(comp).connect(ctx.destination);
  return input;
}

/** Where the pianist is in each tune, kept across a recap's beats. */
export interface SoundState { at: Map<string, number>; visits: Map<string, number> }
export const soundState = (): SoundState => ({ at: new Map(), visits: new Map() });

/** One beat's sound: its sting at `at`, then its tune until `at + seconds`, taken up at the bar where that tune was
 *  last left. It returns the beat's own gain, so the player can fade it when the beat ends or is skipped. */
export function beatSound(ctx: Ctx, bus: AudioNode, tone: Tone | undefined, at: number, seconds: number, state: SoundState): GainNode {
  const g = ctx.createGain(); g.connect(bus);
  const tn: string = tone ?? 'pulp', id = TUNE_OF[tn] ?? 'tell', { hits, beats, tune } = score(id), visit = state.visits.get(id) ?? 0;
  const lead = sting(ctx, g, tn, at), start = at + lead, room = seconds - lead;
  if (room < 1) return g;
  // the Mountain King comes back a little faster and, the third time, an octave up, as the piece itself does
  const bpm = tune.bpm * (id === 'king' ? Math.min(1.5, 1.12 ** visit) : 1), up = id === 'king' && visit >= 2 ? 12 : 0, spb = 60 / bpm;
  const from = state.at.get(id) ?? 0, span = room / spb;
  for (let lap = Math.floor(from / beats); lap * beats < from + span; lap++) for (const h of hits) {
    const t = lap * beats + h.t; if (t < from - 1e-6 || t >= from + span) continue;
    key(ctx, g, h.midi + up, start + (t - from) * spb, h.dur * spb * 0.92, h.vel);
  }
  g.gain.setValueAtTime(1, at + seconds - 0.25); g.gain.linearRampToValueAtTime(0, at + seconds + 0.15);
  state.at.set(id, Math.ceil((from + span) / tune.bar - 1e-6) * tune.bar); state.visits.set(id, visit + 1);
  return g;
}

/** A whole recap's soundtrack as one buffer: each beat's tone and how long it is on screen, in order. */
export async function renderRecapSound(beats: { tone?: Tone; seconds: number }[], sampleRate = 44100): Promise<AudioBuffer> {
  const total = beats.reduce((n, b) => n + b.seconds, 0) + 2.5;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate), bus = soundBus(ctx), state = soundState();
  let at = 0.05; for (const b of beats) { beatSound(ctx, bus, b.tone, at, b.seconds, state); at += b.seconds; }
  return ctx.startRendering();
}

/** A rendered soundtrack as a 16-bit WAV file. */
export function wavOf(buf: AudioBuffer): Uint8Array {
  const ch = buf.numberOfChannels, n = buf.length, out = new DataView(new ArrayBuffer(44 + n * ch * 2)), text = (o: number, s: string): void => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); text(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); text(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  for (let i = 0, o = 44; i < n; i++) for (let c = 0; c < ch; c++, o += 2) out.setInt16(o, Math.max(-1, Math.min(1, data[c][i])) * 32767, true);
  return new Uint8Array(out.buffer);
}
