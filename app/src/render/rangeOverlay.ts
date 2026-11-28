// Fire-Emblem-style range overlay (owner, 2026-11-28): blue squares the combatant can move to, red squares it could
// strike in melee after moving, yellow for a ranged weapon's reach and green for a spell's. Flat tinted quads just above the floor, never picked.
import * as THREE from 'three';
import type { RangeResult } from '../core/range';
import { CELL_FT } from '../core/units';

export const RANGE_COLORS = { move: '#3f8fe0', strike: '#d9453b', ranged: '#e6c032', spell: '#3fbf6f' } as const;
const COLORS = RANGE_COLORS;

function quads(cells: [number, number][], y: number, inset: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const h = CELL_FT / 2 - inset;
  cells.forEach(([x, z], n) => {
    pos.push(x - h, y, z - h, x + h, y, z - h, x + h, y, z + h, x - h, y, z + h);
    const b = n * 4; idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export function buildRangeOverlay(r: RangeResult, elevationFt: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'range-overlay';
  const y = elevationFt + 0.07;
  const layer = (cells: [number, number][], color: string, opacity: number, order: number) => {
    if (!cells.length) return;
    const m = new THREE.Mesh(quads(cells, y, 0.35), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, fog: false }));
    m.renderOrder = order; m.userData.role = 'marker';
    g.add(m);
  };
  // A weapon's or a spell's reach covers a great deal of floor (120 ft is most of a village): it is a faint wash with
  // its rim drawn strongly, so the map still reads under it.
  const band = (cells: [number, number][], color: string) => {
    const k = (x: number, z: number) => `${x},${z}`, set = new Set(cells.map(([x, z]) => k(x, z)));
    const rim = cells.filter(([x, z]) => !set.has(k(x + CELL_FT, z)) || !set.has(k(x - CELL_FT, z)) || !set.has(k(x, z + CELL_FT)) || !set.has(k(x, z - CELL_FT)));
    layer(cells, color, 0.1, 2); layer(rim, color, 0.38, 2);
  };
  band(r.spell, COLORS.spell);
  band(r.ranged, COLORS.ranged);
  layer(r.strike, COLORS.strike, 0.42, 3);
  layer(r.move.map((m) => m.cell), COLORS.move, 0.45, 4);
  g.traverse((c) => { c.userData.role = 'marker'; });
  return g;
}
