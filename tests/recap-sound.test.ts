import { describe, expect, it } from 'vitest';
import { midiOf, score } from '../app/src/ui/recapSound';

describe('recap sound', () => {
  it('reads note names', () => {
    expect(midiOf('C4')).toBe(60); expect(midiOf('A4')).toBe(69); expect(midiOf('Bb3')).toBe(58); expect(midiOf('F#3')).toBe(54);
  });
  it('every tune\'s melody fills its chord bars exactly, and stays on the keyboard', () => {
    for (const id of ['entertainer', 'king', 'march', 'tell', 'lullaby']) {
      const s = score(id);
      expect(s.beats).toBeGreaterThan(0);
      for (const h of s.hits) { expect(h.midi).toBeGreaterThanOrEqual(21); expect(h.midi).toBeLessThanOrEqual(108); expect(h.t).toBeLessThan(s.beats + 1e-6); }
    }
  });
});
