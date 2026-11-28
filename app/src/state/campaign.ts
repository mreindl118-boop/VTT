// Campaign state: reveal log (undoable), tokens, per-level explored memory. The DM window is authoritative.
import type { Vec2 } from '../core/geometry';
import type { CreatureSize } from '../core/units';
import type { HeroFigure } from '../kit/heroes';

export type Reveal =
  | { type: 'room'; location: string; key: string; mode: 'reveal' | 'fog' | 'explored' }
  | { type: 'object'; location: string; id: string }
  | { type: 'secret-door'; location: string; id: string; wallId: string }
  | { type: 'brush'; location: string; level: string; mode: 'reveal' | 'fog' | 'clear'; r: number; pts: Vec2[] };

export interface Token {
  id: string;
  name: string;
  location: string;
  level: string;
  pos: Vec2;
  size: CreatureSize;
  darkvisionFt: number;
  color: string;
  /** Light carried by the token, if any. */
  light?: { bright: number; dim: number };
  /** The party marker, one combatant's own token during an encounter, a creature the DM placed, or a player character
   *  standing on the map in their own token (a party pack's placement; it stays through fights). */
  role?: 'party' | 'member' | 'creature' | 'pc';
  sheetId?: string;
  /** A placed creature: its repository entry, whether players can see it yet, what they call it, its hit points. */
  creatureId?: string;
  hidden?: boolean;
  playerName?: string;
  hp?: { cur: number; max: number };
  /** Conditions the DM has marked on the token (Poisoned, Prone...): shown on its name tag, on the players' side too. */
  conditions?: string[];
  /** Down: dead or dying. A character's miniature lies in its dead pose. */
  down?: boolean;
  /** Transformed: a character's miniature wears its figure's transformed look (kit/heroes.ts, `transform`). */
  transformed?: boolean;
}

/** A character sheet's tactical essentials: what the range overlay needs. */
export interface Sheet {
  id: string;
  name: string;
  color: string;
  speedFt: number;
  /** Melee reach in feet (5 normally, 10 with a reach weapon). */
  reachFt: number;
  /** Normal range of a ranged weapon, 0 for none. */
  rangeFt: number;
  /** Range of the spell the character reaches for most (the green squares); absent or 0 for none. */
  spellFt?: number;
  initMod: number;
  size: CreatureSize;
  darkvisionFt: number;
  kind: 'pc' | 'npc';
  /** From a party pack (core/partyPack.ts): the player's name (DM only), the level, the round token's picture and the
   *  character's own miniature. */
  player?: string;
  level?: number;
  portrait?: string;
  figure?: HeroFigure;
}

export interface Combatant { sheetId: string; tokenId: string; init: number }
export interface Encounter {
  location: string;
  level: string;
  round: number;
  /** Turn order, highest initiative first. */
  order: Combatant[];
  turn: number;
  /** Movement already spent by the current combatant this turn. */
  movedFt: number;
  /** Where the party token stood; it returns there when the encounter ends. */
  partyPos: Vec2;
}

export interface WorldPos { pos: [number, number]; key?: string; trail: { pos: [number, number]; key?: string; miles: number; at: number }[] }

export interface CampaignState {
  id: string;
  name: string;
  reveals: Reveal[];
  tokens: Token[];
  /** Explored memory by `${location}/${level}` (RLE). */
  seen: Record<string, string>;
  doorsOpen: Record<string, boolean>;
  /** Opened containers by `${location}/${objectId}`. */
  opened: Record<string, boolean>;
  /** Where the party is on the world map (miles), the pin it is at, and the trail of moves. */
  world?: WorldPos;
  /** World-map places the DM has revealed to the players (pin keys). */
  worldRevealed?: string[];
  /** The campaign clock: day 1 at the start (day 0 the night before), hours 0–24; newMoon from the calendar. */
  clock?: { day: number; hour: number; newMoon?: number };
  /** Player characters and recurring foes, for initiative and ranges. */
  roster: Sheet[];
  /** The running encounter, if any. */
  encounter?: Encounter;
  updatedAt: number;
}

export function newCampaign(id = 'default'): CampaignState {
  return { id, name: id, reveals: [], tokens: [], seen: {}, doorsOpen: {}, opened: {}, roster: defaultRoster(), updatedAt: Date.now() };
}

/** Derived lookup of what players have been shown (for one location). */
export function revealSets(s: CampaignState, location: string) {
  const objects = new Set<string>();
  const secretDoors = new Set<string>();
  const secretWalls = new Set<string>();
  for (const r of s.reveals) {
    if (r.location !== location) continue;
    if (r.type === 'object') objects.add(r.id);
    if (r.type === 'secret-door') { secretDoors.add(r.id); secretWalls.add(r.wallId); }
  }
  return { objects, secretDoors, secretWalls };
}

/** Four starting sheets the DM edits to match the table. */
export function defaultRoster(): Sheet[] {
  const mk = (id: string, name: string, color: string, reachFt: number, rangeFt: number, initMod: number, darkvisionFt = 0): Sheet => ({ id, name, color, speedFt: 30, reachFt, rangeFt, initMod, size: 'medium', darkvisionFt, kind: 'pc' });
  return [mk('pc-1', 'Fighter', '#d9822b', 5, 0, 1), mk('pc-2', 'Rogue', '#7b5ea7', 5, 80, 3, 60), mk('pc-3', 'Cleric', '#c9b458', 5, 0, 0), mk('pc-4', 'Wizard', '#3b8ea5', 5, 120, 2)];
}
