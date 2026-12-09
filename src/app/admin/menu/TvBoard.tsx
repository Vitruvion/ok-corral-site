'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BOARD_INFO_ID, MENU_SAVED_EVENT, type BoardFallback, type BoardInfo } from './board-status'
import { BOARD_TIMINGS, SCREEN_LABEL, isReadableFit, type BoardScreenName } from '@/lib/tv-board'
import styles from './menu.module.css'

/**
 * "TV board" status + "Preview TV board", at the top of /admin/menu.
 *
 * The board shrinks itself when the menu won't fit (menu-board/board-fit.ts).
 * That keeps everything on screen but makes the text smaller, and nobody
 * standing at the bar would know an addition caused it. So this measures
 * the board the way the TV does and says so.
 *
 * HOW IT MEASURES. /admin/menu/preview is the TV board itself (the same
 * BoardScreen as /menu-board), uncached. It is loaded into a hidden
 * 1920x1080 same-origin iframe -- the TV's own size, since the board is laid
 * out in vw -- and the scale its fit script settles on is read from
 * data-fit. Then the iframe is removed. This runs on load and again after
 * every save (MenuEditor and CocktailCard fire MENU_SAVED_EVENT).
 *
 * EVERY SCREEN. When shows or weekly specials are posted the TV also
 * rotates through a Shows and an Every Week screen, each fitted by the same
 * code. The check waits for those to be fitted too (the preview marks
 * <html data-board-screens="ready">), reads every screen's scale, and
 * reports the smallest, naming the screen it is on.
 *
 * THE NUMBER IS THE TV'S. Before reading, the check waits for the web fonts
 * and every image to load and decode, then re-runs the board's own fit
 * (settleBoard below) -- so it reports the scale the TV settles on, not a
 * first fit made with fallback fonts.
 *
 * WHEN TO WARN. A few percent is invisible from across the bar, and a
 * warning for it would have the owners removing drinks for nothing. So:
 *   scale 1                          "TV board: full size"
 *   below 1, text above the floors   quiet "TV board: 97% · Menu"
 *   below the floors                 the amber notice, naming the screen
 * The floors are CLAUDE.md §12's (detail text 30px, names and prices 44px
 * at 1080p); the cutoff is computed from them and the designed sizes in
 * lib/tv-board.ts (BOARD_READABLE_FIT), never typed as a percent.
 */

const PREVIEW = '/admin/menu/preview'
const W = 1920
const H = 1080
const TIMEOUT_MS = 20000
/** Saves often come in bursts (toggle, toggle); measure once after the last. */
const DEBOUNCE_MS = 500

type Fits = Partial<Record<BoardScreenName, number>>

type Result =
  | { kind: 'checking' }
  | { kind: 'error' }
  | {
      kind: 'measured'
      /** The smallest scale on any screen the TV shows, and that screen. */
      fit: number
      screen: BoardScreenName
      fits: Fits
      /** More than the menu is on the TV. */
      rotation: boolean
      fallback: BoardFallback
    }

type BoardWindow = Window & {
  __boardScreens?: { list: () => BoardScreenName[]; show: (n: BoardScreenName) => void; fits: () => Fits }
}

const ORDER: BoardScreenName[] = ['menu', 'shows', 'weekly']

/** The board in a frame, once it has been fitted: every screen, or null while still fitting. */
function readBoard(frame: HTMLIFrameElement): { fits: Fits; info: BoardInfo } | null {
  const doc = frame.contentDocument
  const win = frame.contentWindow as BoardWindow | null
  if (!doc || !win) return null
  const fit = doc.querySelector('[data-board]')?.getAttribute('data-fit')
  if (!fit || fit === 'pending') return null
  let info: BoardInfo = { fallback: null, rotation: false }
  try {
    info = { ...info, ...(JSON.parse(doc.getElementById(BOARD_INFO_ID)?.textContent || '{}') as BoardInfo) }
  } catch {}
  const menu = parseFloat(fit)
  if (!info.rotation) return { fits: { menu }, info }
  if (doc.documentElement.getAttribute('data-board-screens') !== 'ready' || !win.__boardScreens) return null
  return { fits: { menu, ...win.__boardScreens.fits() }, info }
}

const sleep = (ms: number) => new Promise<void>(res => window.setTimeout(res, Math.max(0, ms)))

/** One rendered frame in `win`, or 100ms if it is not rendering frames. */
const nextFrame = (win: Window) =>
  Promise.race([new Promise<void>(res => win.requestAnimationFrame(() => res())), sleep(100)])

/**
 * Once the board has fitted itself, makes the number final -- the scale
 * the TV itself ends up showing, not a first guess:
 *
 *  1. Web fonts. The board fits without them if they take over 2.5s and
 *     refits when they arrive (board-fit.ts); sizes measured with the
 *     fallback fonts are wrong. Waits until no font is loading.
 *  2. Images. Every <img> on every screen loaded and decoded, as the TV
 *     does before it shows a screen (BoardRotation's imagesReady), capped
 *     at the same BOARD_TIMINGS.imageWaitMs.
 *  3. Two frames, so anything rendered after that is laid out.
 *  4. The board's own fit (window.__boardFitNow, the same function the TV
 *     runs) re-run on the menu and on every rotating screen, and that is
 *     the number read. The frame is thrown away afterwards, so refitting
 *     it changes nothing anyone sees.
 */
async function settleBoard(frame: HTMLIFrameElement, deadline: number): Promise<{ fits: Fits; info: BoardInfo } | null> {
  const doc = frame.contentDocument
  const win = frame.contentWindow as (BoardWindow & { __boardFitNow?: (el: HTMLElement) => number }) | null
  if (!doc || !win) return null
  // Fonts: ready settles when nothing is loading; a font that starts
  // loading afterwards (a late layout) sets status back to 'loading'.
  for (;;) {
    await Promise.race([doc.fonts.ready.then(() => undefined), sleep(deadline - Date.now())])
    await nextFrame(win)
    if (doc.fonts.status === 'loaded') break
    if (Date.now() > deadline) return null
  }
  const imgs = Array.from(doc.querySelectorAll<HTMLImageElement>('[data-board] img, [data-board-screen] img'))
  const imgDeadline = Math.min(deadline, Date.now() + BOARD_TIMINGS.imageWaitMs)
  await Promise.all(
    imgs.map(async img => {
      if (!img.complete) {
        await Promise.race([
          new Promise(res => {
            img.addEventListener('load', res, { once: true })
            img.addEventListener('error', res, { once: true })
          }),
          sleep(imgDeadline - Date.now()),
        ])
      }
      if (img.complete && img.naturalWidth > 0) await img.decode().catch(() => {})
    })
  )
  await nextFrame(win)
  await nextFrame(win)
  const read = readBoard(frame)
  if (!read || !win.__boardFitNow) return read
  const fits: Fits = {}
  for (const n of ORDER) {
    if (read.fits[n] === undefined) continue
    const el = doc.querySelector<HTMLElement>(n === 'menu' ? '[data-board]' : `[data-board-screen="${n}"]`)
    if (el) fits[n] = win.__boardFitNow(el)
  }
  return { fits, info: read.info }
}

/** Loads the board in a hidden iframe and resolves with its fit, then removes it. */
function measureBoard(signal: { cancelled: boolean }): Promise<Result> {
  return new Promise(resolve => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.title = 'TV board size check'
    // Off screen, not display:none -- the board has to be laid out to be
    // measured. Fixed, so it adds nothing to the page's scroll area.
    frame.style.cssText =
      `position:fixed;left:-${W * 4}px;top:0;width:${W}px;height:${H}px;` +
      'border:0;opacity:0;pointer-events:none;'
    frame.src = `${PREVIEW}?check=${Date.now()}`
    const started = Date.now()
    let timer = 0
    let finished = false
    const done = (r: Result) => {
      if (finished) return
      finished = true
      window.clearTimeout(timer)
      frame.remove()
      resolve(r)
    }
    const report = (read: { fits: Fits; info: BoardInfo } | null) => {
      if (signal.cancelled) return done({ kind: 'checking' })
      if (!read) return done({ kind: 'error' })
      // The smallest scale, and the screen it is on (the menu first on a
      // tie: it is on the TV longest).
      let screen: BoardScreenName = 'menu'
      for (const n of ORDER) {
        const v = read.fits[n]
        if (v !== undefined && v < (read.fits[screen] ?? Infinity)) screen = n
      }
      const fit = read.fits[screen]
      done(
        fit !== undefined && Number.isFinite(fit)
          ? {
              kind: 'measured',
              fit,
              screen,
              fits: read.fits,
              rotation: read.info.rotation === true,
              fallback: read.info.fallback ?? null,
            }
          : { kind: 'error' }
      )
    }
    const poll = () => {
      if (signal.cancelled) return done({ kind: 'checking' })
      try {
        const win = frame.contentWindow
        const doc = frame.contentDocument
        if (doc && win && win.location.href !== 'about:blank') {
          // Signed out mid-session: middleware sent the frame to the login page.
          if (!win.location.pathname.startsWith(PREVIEW)) return done({ kind: 'error' })
          if (readBoard(frame)) {
            // Fitted once; now let fonts and images settle and read the final number.
            settleBoard(frame, started + TIMEOUT_MS).then(report, () => done({ kind: 'error' }))
            return
          }
        }
      } catch {
        return done({ kind: 'error' })
      }
      if (Date.now() - started > TIMEOUT_MS) return done({ kind: 'error' })
      timer = window.setTimeout(poll, 150)
    }
    document.body.appendChild(frame)
    timer = window.setTimeout(poll, 150)
  })
}

function reasonText(f: NonNullable<BoardFallback>): string {
  const pick = f.pick ? `“${f.pick}”, the Cocktail of the Month,` : 'The Cocktail of the Month'
  const tail = 'so the TV lists every Saloon Cocktail in its place. That is what is crowding it.'
  if (f.why === 'hidden') return `Why: ${pick} is hidden, ${tail} Show it again or pick another Cocktail of the Month.`
  if (f.why === 'moved') return `Why: ${pick} is no longer in Saloon Cocktails, ${tail} Move it back or pick another Cocktail of the Month.`
  return `Why: ${f.pick ? pick + ' can’t be found' : 'the Cocktail of the Month can’t be found'}, ${tail} Pick another Cocktail of the Month.`
}

/** What to do about a crowded screen. */
function adviceFor(screen: BoardScreenName): string {
  if (screen === 'shows') return 'A shorter show name makes it bigger.'
  if (screen === 'weekly') return 'A shorter name or description on a weekly special makes it bigger.'
  return 'Hide or remove an item to make it bigger.'
}

export default function TvBoard() {
  const [result, setResult] = useState<Result>({ kind: 'checking' })
  const [rechecking, setRechecking] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const current = useRef<{ cancelled: boolean } | null>(null)

  const check = useCallback(async () => {
    if (current.current) current.current.cancelled = true
    const signal = { cancelled: false }
    current.current = signal
    setRechecking(true)
    const r = await measureBoard(signal)
    if (signal.cancelled) return
    current.current = null
    setRechecking(false)
    setResult(r)
  }, [])

  useEffect(() => {
    check()
    let t = 0
    const onSaved = () => {
      window.clearTimeout(t)
      setRechecking(true)
      t = window.setTimeout(check, DEBOUNCE_MS)
    }
    window.addEventListener(MENU_SAVED_EVENT, onSaved)
    return () => {
      window.removeEventListener(MENU_SAVED_EVENT, onSaved)
      window.clearTimeout(t)
      if (current.current) current.current.cancelled = true
    }
  }, [check])

  // Three levels. The board shrinks itself to fit, but a few percent is
  // invisible from across the bar, so only a shrink that takes text below
  // the readability floors (BOARD_READABLE_FIT, lib/tv-board.ts) is a
  // warning. Anything less is a quiet note.
  const level: 'full' | 'shrunk' | 'crowded' | null =
    result.kind !== 'measured' ? null : result.fit >= 1 ? 'full' : isReadableFit(result.fit) ? 'shrunk' : 'crowded'
  const crowded = level === 'crowded'
  const percent = result.kind === 'measured' ? Math.round(result.fit * 100) : 100
  // Other screens that are shrunk too, smallest first after the worst.
  const alsoCrowded =
    result.kind === 'measured'
      ? ORDER.filter(n => n !== result.screen && (result.fits[n] ?? 1) < 1).map(
          n => `${SCREEN_LABEL[n]} ${Math.round((result.fits[n] as number) * 100)}%`
        )
      : []

  return (
    <section
      className={styles.tv}
      aria-label="TV board"
      data-tv-status={result.kind === 'measured' ? String(result.fit) : result.kind}
      data-tv-level={level ?? undefined}
      aria-busy={rechecking}
    >
      <div className={styles.tvRow}>
        <div className={styles.tvStatus} aria-live="polite">
          {result.kind === 'checking' && <span className={styles.tvPill}>TV board: checking size…</span>}
          {result.kind === 'error' && <span className={styles.tvPill}>TV board: couldn’t check the size</span>}
          {level === 'full' && <span className={styles.tvPill}>TV board: full size</span>}
          {level === 'shrunk' && result.kind === 'measured' && (
            <span
              className={styles.tvPill}
              title={`Text on the ${SCREEN_LABEL[result.screen]} screen is shrunk to ${percent}% to fit. Still easy to read from across the bar.`}
            >
              TV board: {percent}% · {SCREEN_LABEL[result.screen]}
            </span>
          )}
          {crowded && result.kind === 'measured' && (
            <span className={`${styles.tvPill} ${styles.tvPillWarn}`}>
              TV board: {percent}% · {SCREEN_LABEL[result.screen]}
            </span>
          )}
          {rechecking && result.kind !== 'checking' && <span className={styles.tvChecking}>checking…</span>}
        </div>
        <button type="button" className={styles.tvPreviewBtn} onClick={() => setPreviewOpen(true)}>
          Preview TV board
        </button>
      </div>
      {crowded && result.kind === 'measured' && (
        <div className={styles.tvWarn} data-tv-warn data-tv-screen={result.screen}>
          <p className={styles.tvWarnText}>
            {result.rotation
              ? `TV board is crowded: text on the ${SCREEN_LABEL[result.screen]} screen is shrunk to ${percent}% to fit. ${adviceFor(result.screen)}`
              : `TV board is crowded: text is shrunk to ${percent}% to fit. ${adviceFor('menu')}`}
          </p>
          {alsoCrowded.length > 0 && (
            <p className={styles.tvReason} data-tv-also>
              Also shrunk: {alsoCrowded.join(', ')}.
            </p>
          )}
          {result.fallback && (result.fits.menu ?? 1) < 1 && (
            <p className={styles.tvReason} data-tv-reason>
              {reasonText(result.fallback)}
            </p>
          )}
        </div>
      )}
      {previewOpen && <TvPreview onClose={() => setPreviewOpen(false)} />}
    </section>
  )
}

/**
 * The board at the TV's own 1920x1080, scaled down to fit the screen whole:
 * no scrolling, nothing cropped. Fresh from the database on every open.
 *
 * When the TV is rotating, a button per screen it rotates through (Menu,
 * Shows, Every Week -- only the ones that exist right now) steps the
 * preview to that screen. The preview itself never rotates.
 */
export function TvPreview({ onClose }: { onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [box, setBox] = useState<{ scale: number; portrait: boolean } | null>(null)
  const [src] = useState(() => `${PREVIEW}?open=${Date.now()}`)
  const [screens, setScreens] = useState<BoardScreenName[]>([])
  const [shown, setShown] = useState<BoardScreenName>('menu')

  // Once the board in the frame is fitted, ask it which screens it has.
  const onFrameLoad = useCallback(() => {
    let tries = 0
    const poll = () => {
      const el = frame.current
      if (!el || tries++ > 200) return
      try {
        const read = readBoard(el)
        if (read) {
          const win = el.contentWindow as BoardWindow | null
          const list = read.info.rotation && win?.__boardScreens ? win.__boardScreens.list() : ['menu' as const]
          setScreens(list)
          setShown('menu')
          return
        }
      } catch {
        return
      }
      window.setTimeout(poll, 150)
    }
    poll()
  }, [])

  const showScreen = (name: BoardScreenName) => {
    try {
      ;(frame.current?.contentWindow as BoardWindow | null)?.__boardScreens?.show(name)
      setShown(name)
    } catch {}
  }

  useLayoutEffect(() => {
    const el = stage.current
    if (!el) return
    const fit = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (w > 0 && h > 0) setBox({ scale: Math.min(w / W, h / H), portrait: h > w })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const html = document.documentElement
    const prev = [html.style.overflow, document.body.style.overflow]
    html.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      html.style.overflow = prev[0]
      document.body.style.overflow = prev[1]
      opener?.focus?.()
    }
  }, [onClose])

  return createPortal(
    <div className={styles.tvOverlay} role="dialog" aria-modal="true" aria-label="TV board preview" data-tv-preview>
      <div className={styles.tvBar}>
        <span className={styles.tvBarTitle}>TV board preview</span>
        {screens.length > 1 && (
          <div className={styles.tvScreens} role="group" aria-label="Screen">
            {screens.map(n => (
              <button
                key={n}
                type="button"
                className={n === shown ? `${styles.tvScreenBtn} ${styles.tvScreenBtnOn}` : styles.tvScreenBtn}
                aria-pressed={n === shown}
                data-tv-screen-btn={n}
                onClick={() => showScreen(n)}
              >
                {SCREEN_LABEL[n]}
              </button>
            ))}
          </div>
        )}
        <button ref={closeBtn} type="button" className={styles.tvClose} onClick={onClose}>
          Close
        </button>
      </div>
      <div ref={stage} className={styles.tvStage}>
        {box && (
          <div className={styles.tvFrameBox} style={{ width: W * box.scale, height: H * box.scale }}>
            <iframe
              ref={frame}
              onLoad={onFrameLoad}
              src={src}
              title="TV board"
              className={styles.tvFrame}
              style={{ width: W, height: H, transform: `scale(${box.scale})` }}
            />
          </div>
        )}
      </div>
      {box?.portrait && <p className={styles.tvHint}>Turn your phone sideways for a bigger view.</p>}
    </div>,
    document.body
  )
}
