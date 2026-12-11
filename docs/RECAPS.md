# Session recaps

Matt, 2026-12-10: *"Can we use mistlab for a different purpose? A scripted dramatic recap of the previous sessions to
show at session start with splash pulp cover style recap phrases with action in the background displayed in VTT, like
Terror! Subtext: the party is struck by a broom in the Death House. Goofy, funny, cute, actually scary, as you see
fit. Run at the end of each session notes."*

A recap is a short show played before a session starts: each beat's splash word slams in as a pulp-cover card, the
card cuts away to that moment staged on its map with the table's own miniatures (standing, fighting, fallen, walking),
the camera drifts, and the splash stays in the corner with its line of subtext in a caption box underneath.

The recap is the table's own file and lives outside this public repo (what happened in a campaign belongs to the
table). The code here only knows how to play one.

## Playing one

1. **The file** is JSON: `{"schema": 1, "kind": "recap", "title": "...", "through": 2, "beats": [...]}`.
2. **Open it:** View menu → *Session recap* → *Open recap…*. The sheet lists the beats, how long the show runs, and
   anything that will not be staged as written. The file stays on this device (localStorage), never in the campaign's
   state. A build that carries the owner's packs (`window.__MISTLAB_PACKS__.recap`) opens with that recap loaded.
3. **Play in this window** (press *Full screen* in the strip that shows when the pointer moves), or **Play on the
   Player Display**: the display plays it and the DM window keeps a small remote (back, pause, on, End). A tap on a
   beat in the list plays here from that beat.
4. **Keys while it plays:** Space pauses, Right and Left step a beat, Esc ends.

While a recap plays, the table is set aside: its state, map, floor, view and camera are kept untouched and come back
exactly when the recap ends. Nothing a recap stands on a map is saved or sent as the table's state. The Player Display
ignores the DM window's table messages until its recap is over, then asks for the table again.

## What the players see

Everything in a recap is shown to the players, so a recap is written only from what they saw at the table.

- The stage is drawn the way the players' side is always drawn: DM-only objects, notes and unrevealed secret doors do
  not show. Only the rooms a beat names (`rooms`) are lit and found; the rest of the map stays dark.
- Name tags are off. An actor shows a tag only with `"label": true`, and a creature's tag is only ever its `as` (the
  name the players know it by), never its entry's name.
- `npm run recap:check -- recap.json not-yet-known.txt` checks every word the players would read (title, kickers,
  splashes, lines, shown tags) against the DM's own list of names and secrets that have not come out at the table,
  one term a line. Any hit fails the check. It also checks the staging against this build (maps, levels, rooms,
  creatures), as the sheet in the app does.

## Beat fields

| Field | Required | Meaning |
|---|---|---|
| `id` | no | A slug for messages (`s01-broom`). |
| `splash` | yes | The shouted word or two. A beat without one is skipped. |
| `sub` | no | The line underneath: what actually happened. |
| `lines` | no | More of the story: lines shown in turn after `sub`, one at a time, like a silent film's title cards. Each adds time to the beat to be read. |
| `kicker` | no | A small line over the splash ("And then", "That night"). |
| `tone` | no | `scary`, `goofy`, `cute`, `grim` or `heroic`: the colours, the lettering and how the splash arrives. Default `grim`. |
| `session` | no | The session the moment is from, shown in the corner. |
| `seconds` | no | How long the staged moment (or the card, for a beat with no map) holds. Default by the length of its words, 4 to 14. |
| `scene` | no | The map it is staged on (a path under `locations/`, e.g. `appB/death-house`). Left out, the beat is a card on its own. A map of another campaign may stand in for a place the table's own maps do not have (a hotel far away): it opens in its own look, its save is read and never written, and the party still stands as the recap's own roster. |
| `level` | no | The map's level id. Default its first. |
| `rooms` | no | Keys of the rooms shown lit and found. Outdoor maps need none. |
| `hour`, `day` | no | The hour (0 to 24) and day the sky and light are set to. |
| `actors` | no | Who stands there (below). |
| `camera` | no | `{ "at": [x, z] or a room key, "dist": feet, "az": degrees, "pitch": degrees, "to": { ...the same, where it has drifted by the end } }`. Whatever is left out comes from the actors: the camera looks at their middle from far enough to hold them, and creeps in and round a little. `az` 0 stands on the map's south side; `pitch` 0 is overhead, 70 is low. |

## Actor fields

| Field | Required | Meaning |
|---|---|---|
| `who` | yes | A roster sheet id (a party pack's character, e.g. `pc-tb`: their own miniature) or a creature id (`specter`). |
| `at` | yes | `[x, z]` in the map's feet. |
| `to`, `move` | no | Where it has walked to, and when, as two fractions of the beat (default the whole beat). |
| `path` | no | The points it walks through on the way (round a corner, through a door), `[[x, z], ...]`. It walks at an even pace, bobbing at its step, facing the way it goes. |
| `hits` | no | Moments it is struck, as fractions of the beat: it reels back from what it faces. |
| `goneAt` | no | It is gone (destroyed, out of sight) from this fraction of the beat. |
| `look` | no | A spot it faces. Left out, it faces the way it walks. |
| `pose` | no | `rest` (weapons away), `fight`, or `down`. |
| `downAt`, `appearAt` | no | It falls, or first shows, this far through the beat (0 to 1). |
| `act` | no | A little business: `spin`, `hop`, `shake`, `sway`, `attack` (lunges at what it faces and back, about once in 1.4 s), `cower` (shrinks back, trembling). |
| `as`, `label` | no | A creature's player-known name (it also picks the look that name has), and whether to show a tag. |
| `size` | no | A creature size, when the figure should stand on a bigger base. |
| `up` | no | Feet above the floor, for a piece on a ledge, a dais or a stair. Pieces stand on the floor's level otherwise, and sink into anything raised. |
| `id` | no | Needed only to tell two of the same `who` apart in messages. |

A recap uses the miniatures and poses the app already has; it adds none.

## Staging on the map

When a beat's map is open, the player settles it against what is drawn there (`app/src/core/recapStage.ts`):

- **Walks go round walls.** A piece whose straight walk would cross a wall or window is routed round it (doors never
  stop a recap walk), keeping its own points and adding turns between them.
- **The camera is not blocked.** The beat's camera is kept when it shows every piece at the start, middle and end of
  the beat; otherwise it turns round the pieces, and if need be looks down more steeply, to the nearest view where no
  wall or other drawn thing (a dais, a tree, a post) on the open level stands in front of anyone. Its drift is kept.
- To see what it chose, set `localStorage mistlab.recapDebug = 1`: the console lists each beat's camera as asked, as
  used, and the share of pieces each shows.

## Pieces

- `app/src/core/recap.ts`: the format, its check, a beat's timing, actors, camera and tokens, and the word check. Pure.
- `app/src/ui/recap.ts`, `recap.css`: the player and the cards.
- `app/src/ui/recapSheet.ts`: the sheet, the remote and the display's listener.
- `app/src/app.ts`: `beginRecap`, `stageRecap`, `endRecap` (the table set aside and given back), and the guards that
  keep a recap out of the save, the table's broadcasts and the streamer's map switching.
- `scripts/recap/check.ts`, `tests/recap.test.ts`.

## Not done

- No sound.
- Actors walk in straight lines and do not animate their limbs; a walk is a slide with an optional hop.
- Tried in a desktop browser with software rendering only: not on Matt's laptop, a TV, or a phone.

## Music

The recap plays with a picture-house pianist on an old upright tack piano (`app/src/ui/recapSound.ts`): a sting as each
splash lands, then a tune by the beat's tone, taken up where that tune last stopped. The tunes are public-domain
compositions set by hand (Joplin's The Entertainer for goofy, Grieg's In the Hall of the Mountain King for scary, Chopin's
Funeral March for grim, Rossini's William Tell finale for heroic, Brahms' Cradle Song for cute). The piano is made from
oscillators and noise: no recording, nothing to license or load. The ♪ button mutes it (remembered as
`mistlab.recapSound`). `renderRecapSound` renders a whole soundtrack offline for a video.
