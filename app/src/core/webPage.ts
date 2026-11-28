// The relationship web: a page the DM keeps beside the app (a `web` folder next to it), opened over the map. There are
// two pages and each window has exactly one: the DM window opens the DM's web, the Player Display opens the players'.
// Nothing here or on the channel carries an address, so no message can point the display at the DM's page.

export type WebMode = 'dm' | 'player';

export const WEB_PAGES = { dm: 'web/dm.html', player: 'web/players.html' } as const;

/** The one page a window may open. Anything that is not the DM window gets the players' page. */
export function webPage(mode: WebMode): string { return mode === 'dm' ? WEB_PAGES.dm : WEB_PAGES.player; }

/** What a page says it is: `<meta name="mistlab-web" content="dm">` or `content="players"`. */
export function webKind(html: string): 'dm' | 'players' | null {
  const m = /<meta\s+name=["']mistlab-web["']\s+content=["'](dm|players)["']/i.exec(html.slice(0, 4096));
  return m ? (m[1].toLowerCase() as 'dm' | 'players') : null;
}

/** Whether a window may show this page: the page must be stamped, and the Player Display takes only a page stamped
 *  for players (a DM page saved under the players' name is refused). */
export function webAllowed(mode: WebMode, html: string): boolean {
  const k = webKind(html);
  return mode === 'dm' ? k === 'dm' : k === 'players';
}
