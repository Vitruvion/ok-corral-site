'use client'

import { useEffect } from 'react'
import { BOARD_TIMINGS } from '@/lib/tv-board'

/**
 * Kiosk refresh.
 *
 * `revalidate` only controls how stale Next's cached render may be — it does
 * nothing on its own for a TV that loaded this page days ago and never
 * navigates. This reloads the window on an interval so the panel actually
 * re-fetches and picks up menu edits.
 *
 * NEVER MID-SCREEN. While the board is rotating (Shows / Every Week, see
 * BoardRotation.tsx), the reload is handed to the rotation, which does it at
 * the next fade-to-black; the page then starts on the menu. With nothing
 * posted there is no rotation and it reloads on the tick, as it always has.
 *
 * Renders nothing.
 */
export default function RefreshLoop({ intervalMs = BOARD_TIMINGS.reloadEveryMs }: { intervalMs?: number }) {
  useEffect(() => {
    const id = setInterval(() => {
      let deferred = false
      try {
        deferred = window.__boardDeferReload?.() === true
      } catch {
        deferred = false
      }
      if (deferred) {
        clearInterval(id)
        // Backstop: if the rotation has not reloaded by the end of a whole
        // cycle (it never should fail to), reload anyway -- a TV that stops
        // picking up edits is worse than one cut-off screen.
        const t = BOARD_TIMINGS
        const cycle =
          t.menuMs + Math.max(t.showsMs, t.weeklyMs) + 2 * (t.fadeOutMs + t.fadeInMs) + t.imageWaitMs + 10_000
        setTimeout(() => window.location.reload(), cycle)
        return
      }
      window.location.reload()
    }, intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])

  return null
}
