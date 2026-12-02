'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import {
  BOARD_TIMINGS,
  SCREEN_LABEL,
  selectTvShows,
  venueDaysUntil,
  venueWeekday,
  weeklyFromToday,
  type BoardScreenName,
} from '@/lib/tv-board'
import type { BoardRotationData, TvShowData, TvWeeklyData } from './board-data'
import styles from './menu-board.module.css'

/**
 * The Shows and Every Week screens, and the rotation between them and the
 * menu. Rendered only when something is posted; with nothing posted
 * /menu-board is the menu alone, exactly as before.
 *
 *   both:      Menu 45s -> Shows 20s -> Menu 45s -> Every Week 20s -> ...
 *   only one:  Menu 45s -> that screen 20s -> ...
 * (BOARD_TIMINGS in lib/tv-board.ts.) A switch fades the current screen to
 * black and then the next one in, opacity only -- the one property a
 * Raspberry Pi driving a 4K panel animates for free on the compositor.
 *
 * HOW A SWITCH GOES. The next screen is prepared while it is still
 * invisible: re-rendered for the current time (TONIGHT, a show that has
 * ended), its posters loaded and decoded, and its type fitted by the
 * board's own shrink-to-fit (window.__boardFitNow, board-fit.ts). Only
 * then does the fade start, so nothing pops in late and nothing resizes
 * on screen.
 *
 * THE 5-MINUTE RELOAD never cuts a screen off. RefreshLoop asks
 * window.__boardDeferReload first; while rotating, the reload waits for
 * the next fade-to-black and happens there. The page always starts on the
 * menu, so the TV comes back on the menu.
 *
 * The screens are rendered after mount, not on the server: what they show
 * depends on the TV's clock, and the page is cached for 5 minutes.
 *
 * mode 'preview' (/admin/menu/preview): no rotation and no reload. The
 * editor steps through the screens with window.__boardScreens.
 */

type Mode = 'tv' | 'preview'
type Rendered = {
  at: Date
  soldOut: Record<string, boolean>
  /** Each poster's drawn width in CSS px, measured from its frame: its `sizes`. */
  px: Record<string, number>
}

declare global {
  interface Window {
    __boardFitNow?: (el: HTMLElement) => number
    __boardDeferReload?: () => boolean
    __boardScreens?: {
      list: () => BoardScreenName[]
      show: (name: BoardScreenName) => void
      fits: () => Partial<Record<BoardScreenName, number>>
    }
    __boardTimeline?: { t: number; event: string; screen: BoardScreenName }[]
  }
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export default function BoardRotation({ data, mode }: { data: BoardRotationData; mode: Mode }) {
  // Null until mounted: nothing of the screens is in the server HTML.
  const [r, setR] = useState<Rendered | null>(null)
  const [brokenPosters, setBroken] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let alive = true
    const menu = document.querySelector<HTMLElement>('[data-board]')
    if (!menu) return
    const timeline: NonNullable<Window['__boardTimeline']> = (window.__boardTimeline = [])
    const log = (event: string, screen: BoardScreenName) => {
      timeline.push({ t: Date.now(), event, screen })
      if (timeline.length > 200) timeline.shift()
    }

    const screenEl = (name: BoardScreenName): HTMLElement | null =>
      name === 'menu' ? menu : document.querySelector<HTMLElement>(`[data-board-screen="${name}"]`)

    // ── What exists right now ──
    const available = (at: Date): BoardScreenName[] => {
      const out: BoardScreenName[] = []
      if (selectTvShows(data.shows, at).length > 0) out.push('shows')
      if (data.weekly.length > 0) out.push('weekly')
      return out
    }

    // ── Live sold-out state, from the website's own availability endpoint ──
    const ticketed = data.shows.filter(s => s.tickets)
    let soldOut: Record<string, boolean> = {}
    const fetchSoldOut = async () => {
      const next = { ...soldOut }
      await Promise.all(
        ticketed.map(async s => {
          try {
            const res = await fetch(`/api/tickets/availability?event=${encodeURIComponent(s.id)}`, {
              cache: 'no-store',
              signal: AbortSignal.timeout(4000),
            })
            if (!res.ok) return
            const a = await res.json()
            next[s.id] = a.sold_out === true
          } catch {
            // Unknown: keep what we had. The ticket page says sold out anyway.
          }
        })
      )
      soldOut = next
    }

    // ── Render for a moment in time, synchronously, so it can be measured ──
    const px: Record<string, number> = {}
    const render = (at: Date) => {
      flushSync(() => setR({ at, soldOut, px: { ...px } }))
    }

    // Posters are served at the size they are drawn. A poster's frame is
    // sized by the layout alone (the cell and the poster's stored shape),
    // so it is measured BEFORE the image exists, and the image is then
    // rendered with sizes="<that width>px": the browser fetches the
    // smallest srcset width that is sharp on this screen, 1080p or 4K.
    const measurePosters = (): boolean => {
      let added = false
      document.querySelectorAll<HTMLElement>('[data-board-screen="shows"] [data-poster-frame]').forEach(f => {
        const id = f.getAttribute('data-poster-frame')
        const w = Math.ceil(f.getBoundingClientRect().width)
        if (id && w > 0 && !px[id]) {
          px[id] = w
          added = true
        }
      })
      return added
    }
    const layoutShows = (at: Date) => {
      render(at)
      fit('shows')
      if (measurePosters()) render(at)
    }

    const fit = (name: BoardScreenName) => {
      const el = screenEl(name)
      if (!el || name === 'menu' || !window.__boardFitNow) return
      window.__boardFitNow(el)
      try {
        window.dispatchEvent(new CustomEvent('board-screen-fitted', { detail: { name, el } }))
      } catch {}
    }

    const imagesReady = async (name: BoardScreenName) => {
      const el = screenEl(name)
      if (!el) return
      const imgs = Array.from(el.querySelectorAll('img'))
      const deadline = Date.now() + BOARD_TIMINGS.imageWaitMs
      await Promise.all(
        imgs.map(async img => {
          if (!img.complete) {
            await Promise.race([
              new Promise(res => {
                img.addEventListener('load', res, { once: true })
                img.addEventListener('error', res, { once: true })
              }),
              sleep(Math.max(0, deadline - Date.now())),
            ])
          }
          if (img.complete && img.naturalWidth > 0) await img.decode().catch(() => {})
        })
      )
    }

    const prepare = async (name: BoardScreenName) => {
      if (name === 'shows') layoutShows(new Date())
      else render(new Date())
      await imagesReady(name)
      // A poster that failed is dropped by its onError; let that render.
      await sleep(0)
      fit(name)
    }

    // ── Visibility: opacity only ──
    const setState = (el: HTMLElement, state: 'in' | 'out' | 'off', ms = 0) => {
      el.style.transitionDuration = `${ms}ms`
      el.setAttribute('data-screen-state', state)
    }
    const showOnly = (name: BoardScreenName) => {
      for (const n of ['menu', 'shows', 'weekly'] as BoardScreenName[]) {
        const el = screenEl(n)
        if (el) setState(el, n === name ? 'in' : 'off')
      }
    }

    // ── The 5-minute reload, deferred to the next fade-to-black ──
    let current: BoardScreenName = 'menu'
    let reloadDue = false
    window.__boardDeferReload = () => {
      if (!alive || mode !== 'tv') return false
      // Menu only right now: nothing to cut off, reload as before.
      if (current === 'menu' && available(new Date()).length === 0) return false
      reloadDue = true
      log('reload-due', current)
      return true
    }

    const whenMenuFitted = () =>
      new Promise<void>(res => {
        if (menu.getAttribute('data-fit') && menu.getAttribute('data-fit') !== 'pending') return res()
        window.addEventListener('board-fitted', () => res(), { once: true })
      })

    const run = async () => {
      // Fonts are in once the menu is fitted (board-fit.ts waits for them).
      await whenMenuFitted()
      if (!alive) return
      if (ticketed.length) await fetchSoldOut()
      const at = new Date()
      layoutShows(at)
      fit('weekly')
      // If the fonts arrive late the menu refits; the screens follow.
      window.addEventListener('board-fitted', () => {
        for (const n of ['shows', 'weekly'] as BoardScreenName[]) if (n !== current) fit(n)
      })

      window.__boardScreens = {
        list: () => ['menu', ...available(new Date())],
        show: name => {
          if (name === 'shows') layoutShows(new Date())
          else if (name === 'weekly') {
            render(new Date())
            fit(name)
          }
          current = name
          showOnly(name)
        },
        fits: () => {
          const out: Partial<Record<BoardScreenName, number>> = {}
          for (const n of ['menu', ...available(new Date())] as BoardScreenName[]) {
            const f = parseFloat(screenEl(n)?.getAttribute('data-fit') ?? '')
            if (Number.isFinite(f)) out[n] = f
          }
          return out
        },
      }
      document.documentElement.setAttribute('data-board-screens', 'ready')
      if (mode !== 'tv') return

      setState(menu, 'in')
      log('shown', 'menu')
      let nextOther: BoardScreenName = 'shows'
      while (alive) {
        const hold =
          current === 'menu' ? BOARD_TIMINGS.menuMs : current === 'shows' ? BOARD_TIMINGS.showsMs : BOARD_TIMINGS.weeklyMs
        // Sold-out state is refreshed during the menu, ready for the switch.
        const fresh = current === 'menu' && ticketed.length ? fetchSoldOut() : Promise.resolve()
        // The next screen is prepared during the end of this one, so the
        // fade starts exactly when the hold is up.
        const holdEnd = Date.now() + hold
        const untilEnd = () => sleep(Math.max(0, holdEnd - Date.now()))
        await sleep(Math.max(0, hold - Math.min(BOARD_TIMINGS.prepareLeadMs, hold / 2)))
        await fresh
        if (!alive) return

        let next: BoardScreenName = 'menu'
        if (current === 'menu') {
          const avail = available(new Date())
          if (avail.length === 0) {
            // Nothing else right now (the last show just ended): stay on
            // the menu, no fade. A reload that was waiting happens now.
            await untilEnd()
            if (reloadDue) {
              log('reload', current)
              window.location.reload()
              return
            }
            continue
          }
          next = avail.length === 2 ? nextOther : avail[0]
          if (avail.length === 2) nextOther = next === 'shows' ? 'weekly' : 'shows'
        }

        if (next !== 'menu') await prepare(next)
        await untilEnd()
        if (!alive) return

        const from = screenEl(current)!
        log('fade-out', current)
        setState(from, 'out', BOARD_TIMINGS.fadeOutMs)
        await sleep(BOARD_TIMINGS.fadeOutMs)
        setState(from, 'off')
        if (reloadDue) {
          // Black: the one moment a reload costs nothing.
          log('reload', current)
          window.location.reload()
          return
        }

        const to = screenEl(next)!
        setState(to, 'out')
        // Commit opacity 0 before the transition to 1, or there is no fade.
        void to.offsetWidth
        log('fade-in', next)
        setState(to, 'in', BOARD_TIMINGS.fadeInMs)
        await sleep(BOARD_TIMINGS.fadeInMs)
        current = next
        log('shown', next)
      }
    }
    run().catch(() => {
      // Never leave the TV on black: back to the menu, and the 5-minute
      // reload goes back to plain reloading.
      try {
        showOnly('menu')
      } catch {}
      delete window.__boardDeferReload
    })

    return () => {
      alive = false
      delete window.__boardDeferReload
    }
    // The data is fixed for the life of the page; it reloads to change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!r) return null
  const shows = selectTvShows(data.shows, r.at)
  const weekly = weeklyFromToday(data.weekly, r.at)
  const today = venueWeekday(r.at)
  return (
    <>
      {shows.length > 0 && (
        <ShowsScreen
          shows={shows}
          at={r.at}
          soldOut={r.soldOut}
          px={r.px}
          broken={brokenPosters}
          onBroken={id => setBroken(b => ({ ...b, [id]: true }))}
        />
      )}
      {weekly.length > 0 && <WeeklyScreen rows={weekly} today={today} />}
    </>
  )
}

// ── Shows ─────────────────────────────────────────────────────────

function ShowsScreen({
  shows,
  at,
  soldOut,
  px,
  broken,
  onBroken,
}: {
  shows: TvShowData[]
  at: Date
  soldOut: Record<string, boolean>
  px: Record<string, number>
  broken: Record<string, boolean>
  onBroken: (id: string) => void
}) {
  const n = shows.length
  const one = n === 1
  const posters = shows.map(s => (s.poster && !broken[s.id] ? s.poster : null))
  const ratios = posters.map(p => (p ? p.w / p.h : 0))
  const rmax = Math.max(...ratios, 0.01)
  const anyPoster = posters.some(Boolean)
  return (
    <div
      className={`${styles.board} ${styles.screen}`}
      data-board-screen="shows"
      data-screen-state="off"
      aria-hidden="true"
    >
      <header className={styles.header}>
        <span className={styles.markName}>Upcoming Shows</span>
      </header>
      <div
        className={one ? (anyPoster ? styles.showsOne : styles.showsOneText) : anyPoster ? styles.showsMany : styles.showsManyText}
        data-board-column="0"
        style={{ '--n': n, '--rmax': rmax } as CSSProperties}
      >
        {shows.map((s, i) => {
          const poster = posters[i]
          const days = venueDaysUntil(s.date, at)
          const badge = days === 0 ? 'Tonight' : days === 1 ? 'Tomorrow' : null
          return [
            anyPoster && (
              <div
                key={s.id + ':p'}
                className={styles.posterCell}
                style={{ gridColumn: one ? 1 : i + 1, gridRow: 1 }}
              >
                {poster && (
                  <div
                    className={styles.posterFrame}
                    style={{ '--r': ratios[i] } as CSSProperties}
                    data-poster-frame={s.id}
                  >
                    {/* Rendered once its frame is measured (see measurePosters). */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {px[s.id] > 0 && <img
                      className={styles.posterImg}
                      src={poster.src}
                      srcSet={poster.srcSet ?? undefined}
                      sizes={poster.srcSet ? `${px[s.id]}px` : undefined}
                      width={poster.w}
                      height={poster.h}
                      alt=""
                      decoding="async"
                      loading="eager"
                      onError={() => onBroken(s.id)}
                    />}
                  </div>
                )}
              </div>
            ),
            <div
              key={s.id + ':i'}
              className={one ? styles.showInfoOne : styles.showInfo}
              style={{ gridColumn: one ? (anyPoster ? 2 : 1) : i + 1, gridRow: one ? 1 : anyPoster ? 2 : 1 }}
              data-board-item={s.name}
            >
              {badge && (
                <span className={badge === 'Tonight' ? styles.badgeTonight : styles.badgeTomorrow} data-show-badge={badge}>
                  {badge}
                </span>
              )}
              <h2 className={styles.showName}>{s.name}</h2>
              <div className={styles.showDetails}>
                <div className={styles.showText}>
                  <p className={styles.showDate}>{one ? s.dateLong : s.dateShort}</p>
                  {s.timeLines.map(l => (
                    <p key={l} className={styles.showTime}>
                      {l}
                    </p>
                  ))}
                  <p className={styles.showPrice}>{s.price}</p>
                </div>
                {s.tickets &&
                  (soldOut[s.id] ? (
                    <div className={styles.soldOut} data-show-soldout>
                      Sold out
                    </div>
                  ) : (
                    <div className={styles.showQr} data-show-qr={s.tickets.url}>
                      <div className={styles.showQrCode} dangerouslySetInnerHTML={{ __html: s.tickets.qrSvg }} />
                      <span className={styles.showQrLabel}>Scan for tickets</span>
                    </div>
                  ))}
              </div>
            </div>,
          ]
        })}
      </div>
    </div>
  )
}

// ── Every Week ───────────────────────────────────────────────────

function WeeklyScreen({ rows, today }: { rows: TvWeeklyData[]; today: string }) {
  return (
    <div
      className={`${styles.board} ${styles.screen}`}
      data-board-screen="weekly"
      data-screen-state="off"
      aria-hidden="true"
    >
      <header className={styles.header}>
        <span className={styles.markName}>Every Week</span>
      </header>
      <div className={styles.weekly} data-board-column="0">
        <ul className={styles.weekList}>
          {rows.map(r => {
            const isToday = r.day === today
            return (
              <li
                key={r.id}
                className={isToday ? `${styles.weekRow} ${styles.weekRowToday}` : styles.weekRow}
                data-board-item={r.name}
                data-week-day={r.day}
                data-week-today={isToday ? 'true' : undefined}
              >
                <span className={styles.weekDay}>{r.dayName}</span>
                <div className={styles.weekMain}>
                  <div className={styles.weekHead}>
                    <span className={styles.weekName}>{r.name}</span>
                    {isToday && <span className={styles.weekTag}>Tonight</span>}
                  </div>
                  {r.support && <p className={styles.weekDesc}>{r.support}</p>}
                </div>
                <span className={styles.weekTime}>{r.time}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

export { SCREEN_LABEL }
