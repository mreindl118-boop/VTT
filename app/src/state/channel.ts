// DM window <-> Player Display. The DM's slider value is never sent.
import type { CampaignState } from './campaign';

export type Msg =
  | { kind: 'hello' }
  // `look`: the DM's active map is one the camera came to (no travel); `home` is the map the party was taken to. With
  // the players' camera unlocked (`camLocked` false) the display stays on the party's map.
  | { kind: 'state'; state: CampaignState; location: string; level: string; from?: { parent: string; level: string; key: string; child: string }; nested?: boolean; camLocked?: boolean; look?: { home: string; level?: string } }
  | { kind: 'camera'; pos: [number, number, number]; target: [number, number, number]; locked: boolean }
  // The token the DM has picked up, so the display rings it and shows its ranges; never a creature still hidden.
  | { kind: 'select'; id: string | null }
  // Show or put away the players' web on the display. It names no page: the display has only its own (core/webPage.ts).
  | { kind: 'web'; open: boolean }
  | { kind: 'layout'; grid: 'square' | 'hex'; gridOn: boolean; lowWalls: boolean; cut?: number; fog?: boolean; nested?: boolean };

export class Channel {
  private bc: BroadcastChannel | null;
  constructor(onMsg: (m: Msg) => void) {
    this.bc = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('mistlab');
    if (this.bc) this.bc.onmessage = (e) => onMsg(e.data as Msg);
  }
  send(m: Msg): void { this.bc?.postMessage(m); }
}
