'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BOARD_INFO_ID, MENU_SAVED_EVENT, type BoardFallback, type BoardInfo } from './board-status'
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
 */

const PREVIEW = '/admin/menu/preview'
const W = 1920
const H = 1080
const TIMEOUT_MS = 20000
/** Saves often come in bursts (toggle, toggle); measure once after the last. */
const DEBOUNCE_MS = 500

type Result =
  | { kind: 'checking' }
  | { kind: 'error' }
  | { kind: 'measured'; fit: number; fallback: BoardFallback }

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
    const done = (r: Result) => {
      window.clearTimeout(timer)
      frame.remove()
      resolve(r)
    }
    const poll = () => {
      if (signal.cancelled) return done({ kind: 'checking' })
      try {
        const win = frame.contentWindow
        const doc = frame.contentDocument
        if (doc && win && win.location.href !== 'about:blank') {
          // Signed out mid-session: middleware sent the frame to the login page.
          if (!win.location.pathname.startsWith(PREVIEW)) return done({ kind: 'error' })
          const fit = doc.querySelector('[data-board]')?.getAttribute('data-fit')
          if (fit && fit !== 'pending') {
            let info: BoardInfo = { fallback: null }
            try {
              info = JSON.parse(doc.getElementById(BOARD_INFO_ID)?.textContent || '{}') as BoardInfo
            } catch {}
            const n = parseFloat(fit)
            return done(Number.isFinite(n) ? { kind: 'measured', fit: n, fallback: info.fallback ?? null } : { kind: 'error' })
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

  const crowded = result.kind === 'measured' && result.fit < 1
  const percent = result.kind === 'measured' ? Math.round(result.fit * 100) : 100

  return (
    <section className={styles.tv} aria-label="TV board" data-tv-status={result.kind === 'measured' ? String(result.fit) : result.kind} aria-busy={rechecking}>
      <div className={styles.tvRow}>
        <div className={styles.tvStatus} aria-live="polite">
          {result.kind === 'checking' && <span className={styles.tvPill}>TV board: checking size…</span>}
          {result.kind === 'error' && <span className={styles.tvPill}>TV board: couldn’t check the size</span>}
          {result.kind === 'measured' && !crowded && <span className={styles.tvPill}>TV board: full size</span>}
          {result.kind === 'measured' && crowded && <span className={`${styles.tvPill} ${styles.tvPillWarn}`}>TV board: {percent}%</span>}
          {rechecking && result.kind !== 'checking' && <span className={styles.tvChecking}>checking…</span>}
        </div>
        <button type="button" className={styles.tvPreviewBtn} onClick={() => setPreviewOpen(true)}>
          Preview TV board
        </button>
      </div>
      {crowded && result.kind === 'measured' && (
        <div className={styles.tvWarn} data-tv-warn>
          <p className={styles.tvWarnText}>
            TV board is crowded: text is shrunk to {percent}% to fit. Hide or remove an item to make it bigger.
          </p>
          {result.fallback && <p className={styles.tvReason} data-tv-reason>{reasonText(result.fallback)}</p>}
        </div>
      )}
      {previewOpen && <TvPreview onClose={() => setPreviewOpen(false)} />}
    </section>
  )
}

/**
 * The board at the TV's own 1920x1080, scaled down to fit the screen whole:
 * no scrolling, nothing cropped. Fresh from the database on every open.
 */
function TvPreview({ onClose }: { onClose: () => void }) {
  const stage = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const [box, setBox] = useState<{ scale: number; portrait: boolean } | null>(null)
  const [src] = useState(() => `${PREVIEW}?open=${Date.now()}`)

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
        <button ref={closeBtn} type="button" className={styles.tvClose} onClick={onClose}>
          Close
        </button>
      </div>
      <div ref={stage} className={styles.tvStage}>
        {box && (
          <div className={styles.tvFrameBox} style={{ width: W * box.scale, height: H * box.scale }}>
            <iframe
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
