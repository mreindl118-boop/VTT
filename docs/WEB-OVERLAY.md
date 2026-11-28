# The relationship web over the map

Matt, 2026-11-28: "build the barovia web (isolated by player and dm view) into an icon that is in the VTT that opens
it over the screen."

The web itself is the DM's own material and is never in this repository. The app only opens it: two pages the DM
keeps in a `web` folder beside the app (in the play folder, `web/` next to `app/`).

| Window | Page | How it opens |
|---|---|---|
| DM window | `web/dm.html` | the web button in the top bar (three linked dots); Esc or the cross closes it |
| Player Display | `web/players.html` | the DM presses "Show the players' web on the display" (in the web's header, or View > Players' web on display); a "Web" button on the display does the same by hand |

The buttons appear only when the page is there. Without a `web` folder the app looks as it did.

## What keeps the DM's web off the display

1. **One page per window.** `core/webPage.ts` gives the Player Display `web/players.html` whatever it is asked.
2. **No address on the channel.** The DM window's message is `{ kind: 'web', open }`: show or put away, nothing else.
3. **A stamp.** A page says what it is (`<meta name="mistlab-web" content="dm">` or `content="players"`). The display
   opens only a page stamped `players`, so a DM page saved under the players' name is refused.
4. **A sandbox.** The display frames its page with its own empty storage; it cannot read what the DM's page or the
   app keep in the browser.
5. **The launcher.** `play/serve.mjs` answers 403 to the Player Display for any file in `web/` other than
   `players.html`. It knows the display by `?display=player` in its address, so a window turned into the display
   with "This window is the display" is held by 1 to 4 only.

`tests/web-overlay.test.ts` covers 1 to 5.

## Making the pages

Any self-contained HTML page with the stamp in its first lines works. For the Curse of Strahd table they are built
outside the repository from the saved web; the players' page is written only after its leak scan finds nothing.
