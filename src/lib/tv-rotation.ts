/**
 * The TV board's screen switches: whether the Shows and the Every Week
 * screens may appear on /menu-board at all.
 *
 * WHERE IT LIVES. One row in `site_settings` (key text, value jsonb -- the
 * table already exists, so no migration):
 *
 *   key   = 'tv_rotation'
 *   value = { "shows": true, "weekly": true }
 *
 * WITH NO ROW, both are on: the board behaves exactly as it did before the
 * switches existed. A field that is missing or not a boolean also reads as
 * on, so a hand-edited row degrades to today's behaviour, never to a blank
 * screen.
 *
 * WHAT A SWITCH DOES. Off: that screen never appears, whatever is posted.
 * On: it appears only when something is posted, as before. Both off (or
 * nothing posted on the ones that are on): the menu only, no rotation, no
 * fades. Applied in one place -- getBoardRotation() in
 * menu-board/board-data.ts leaves a switched-off screen's data empty, so
 * the board, the admin preview, the status line and its screen buttons all
 * follow from the same data, and "both off" takes exactly the code path of
 * "nothing posted".
 *
 * Written only by /api/admin/tv-rotation (admin role, service role key);
 * read publicly by the board (getTvRotation() in lib/queries.ts), like
 * every site_settings row. Switched at /admin and /admin/menu
 * (admin/TvScreens.tsx).
 *
 * Client-safe: plain data and pure functions.
 */

export const TV_ROTATION_KEY = 'tv_rotation'

export type TvRotation = { shows: boolean; weekly: boolean }

export const DEFAULT_TV_ROTATION: TvRotation = { shows: true, weekly: true }

/** A stored value as switches. Missing or malformed -> on. */
export function parseTvRotation(value: unknown): TvRotation {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    shows: typeof v.shows === 'boolean' ? v.shows : DEFAULT_TV_ROTATION.shows,
    weekly: typeof v.weekly === 'boolean' ? v.weekly : DEFAULT_TV_ROTATION.weekly,
  }
}

/** What is posted for each screen, for the switches' state lines. */
export type TvPosted = {
  /** Upcoming active shows (the website's list). The TV shows the soonest TV_MAX_SHOWS. */
  shows: number
  /** Active weekly specials. */
  weekly: number
}

/** The admin API's answer: the switches and what is posted. */
export type TvScreensState = { setting: TvRotation; posted: TvPosted }
