/**
 * The TV board's rotation: what is on each screen and for how long.
 *
 * /menu-board is the menu. When something is posted it also rotates through
 * a Shows screen (upcoming shows) and an Every Week screen (the weekly
 * specials). With nothing posted it is the menu and nothing else -- no
 * rotation, no fades.
 *
 * Client-safe: plain data and pure functions. The board's client component
 * (menu-board/BoardRotation.tsx) and the events editor's "On TV" pill both
 * import it, so there is ONE answer to "which shows are on the TV".
 */
import { eventDateParts, venueTodayParts, VENUE_TZ } from './events'
import { dayIndex, type DayAbbr, DAY_ABBRS } from './recurring'

/**
 * Every timing in the rotation, in one place. Changing a number here is
 * the whole change.
 *
 *   both posted:  Menu 45s -> Shows 20s -> Menu 45s -> Every Week 20s -> ...
 *   one posted:   Menu 45s -> that screen 20s -> ...
 *   neither:      the menu only, no rotation and no fades
 *
 * Each switch fades the current screen out to black, then the next one in.
 * The holds are the time a screen is fully shown; the fades are on top.
 */
export const BOARD_TIMINGS = {
  menuMs: 45_000,
  showsMs: 20_000,
  weeklyMs: 20_000,
  fadeOutMs: 500,
  fadeInMs: 500,
  /** The TV reloads itself this often to pick up edits -- but only at a
   *  fade-to-black while it is rotating, never in the middle of a screen. */
  reloadEveryMs: 5 * 60_000,
  /** The next screen is prepared (re-rendered for the time, posters decoded,
   *  type fitted) this long before the current one's hold is up, so the
   *  fade starts on time. */
  prepareLeadMs: 3_000,
  /** Before a fade starts, at most this long is spent waiting for the next
   *  screen's images to finish loading. They start loading on page load,
   *  so in practice they are long since ready. */
  imageWaitMs: 8_000,
} as const

/** At most this many shows on the Shows screen, soonest first. */
export const TV_MAX_SHOWS = 3

export type BoardScreenName = 'menu' | 'shows' | 'weekly'

export const SCREEN_LABEL: Record<BoardScreenName, string> = {
  menu: 'Menu',
  shows: 'Shows',
  weekly: 'Every Week',
}

/**
 * How far the board may shrink before it stops being readable from across
 * the bar. The board's shrink-to-fit (menu-board/board-fit.ts) scales every
 * size by one number, --fit; the /admin/menu status (admin/menu/TvBoard.tsx)
 * only warns once that number would take text below these floors
 * (CLAUDE.md §12), on any screen the TV shows.
 *
 * `designed` is the SMALLEST designed size in each group, in px at
 * 1920x1080 (1vw = 19.2px), from menu-board.module.css:
 *   detail  1.7708u = 34px: .itemDesc, .featureDesc, .showTime (2-3 shows),
 *           .weekDesc
 *   name    2.4479u = 47px: .itemName, .itemPrice, .showDate and .showPrice
 *           (2-3 shows), .weekName, .weekTime
 * Everything else in the group is designed larger. If one of those sizes
 * changes, change it here: the cutoff follows.
 */
export const BOARD_TYPE_FLOORS = {
  detail: { designed: 1.7708 * 19.2, floor: 30 },
  name: { designed: 2.4479 * 19.2, floor: 44 },
} as const

/**
 * The smallest --fit at which every group is still at or above its floor:
 * max(30/34, 44/47) = 0.936 today. The board's fit is floored to 0.01, so
 * 0.94 is readable and 0.93 is not.
 */
export const BOARD_READABLE_FIT = Math.max(
  ...Object.values(BOARD_TYPE_FLOORS).map(t => t.floor / t.designed)
)

/** Whether text on a screen fitted at `fit` is still at or above every floor. */
export function isReadableFit(fit: number): boolean {
  return Object.values(BOARD_TYPE_FLOORS).every(t => t.designed * fit >= t.floor - 1e-6)
}

type Dated = { date: string; sort_order?: number | null; name: string }

/**
 * Days from today to the show's date, at the venue (America/Los_Angeles):
 * 0 tonight, 1 tomorrow, negative once its day is over. Null when the date
 * cannot be read.
 */
export function venueDaysUntil(date: string, now: Date = new Date()): number | null {
  const ev = eventDateParts(date)
  if (!ev) return null
  const t = venueTodayParts(now)
  return Math.round((Date.UTC(ev.y, ev.m - 1, ev.d) - Date.UTC(t.y, t.m - 1, t.d)) / 86_400_000)
}

/**
 * The shows on the TV: the website's upcoming shows (callers pass ACTIVE
 * shows -- the website's query), still upcoming by the website's own rule
 * (its venue calendar day has not ended), soonest first, at most three.
 *
 * "Over" is the website's rule, exactly: a show stays up through the end of
 * its day in Pacific time and drops at midnight, so the TV and the site
 * never disagree about whether it is still on. A date that cannot be read
 * is kept, as the site keeps it.
 */
export function selectTvShows<T extends Dated>(active: T[], now: Date = new Date(), max: number = TV_MAX_SHOWS): T[] {
  return active
    .filter(e => {
      const d = venueDaysUntil(e.date, now)
      return d === null || d >= 0
    })
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      const da = eventDateParts(a.e.date), db = eventDateParts(b.e.date)
      const ka = da ? Date.UTC(da.y, da.m - 1, da.d) : Infinity
      const kb = db ? Date.UTC(db.y, db.m - 1, db.d) : Infinity
      return ka - kb || (a.e.sort_order ?? 0) - (b.e.sort_order ?? 0) || a.i - b.i
    })
    .slice(0, max)
    .map(x => x.e)
}

/** 'Friday, December 12' (long) or 'Fri, Dec 12' (short), for a YYYY-MM-DD date. */
export function showDateLabel(date: string, style: 'long' | 'short'): string {
  const p = eventDateParts(date)
  if (!p) return date
  // Noon UTC on that calendar date, formatted in UTC: the day can't shift.
  return new Date(Date.UTC(p.y, p.m - 1, p.d, 12)).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: style === 'long' ? 'long' : 'short',
    month: style === 'long' ? 'long' : 'short',
    day: 'numeric',
  })
}

/** Today's weekday at the venue, as the weekly specials' day code. */
export function venueWeekday(now: Date = new Date()): DayAbbr {
  const short = new Intl.DateTimeFormat('en-US', { timeZone: VENUE_TZ, weekday: 'short' }).format(now)
  return short.slice(0, 3).toUpperCase() as DayAbbr
}

/**
 * The weekly specials starting from today: the website's order (Monday
 * first, then start time -- fetchRecurring already sorts them) turned so
 * today's day leads and the week runs on from there.
 */
export function weeklyFromToday<T extends { day: string }>(sorted: T[], now: Date = new Date()): T[] {
  const today = DAY_ABBRS.indexOf(venueWeekday(now))
  const rank = (d: string) => {
    const i = dayIndex(d)
    return i >= DAY_ABBRS.length ? 99 : (i - today + 7) % 7
  }
  return sorted.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r.day) - rank(b.r.day) || a.i - b.i).map(x => x.r)
}

/** The show's ticket page: the homepage with that show open on its tickets. */
export function showTicketUrl(siteUrl: string, slug: string): string {
  return `${siteUrl}/?show=${encodeURIComponent(slug)}`
}
