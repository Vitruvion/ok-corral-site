'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { TvScreensState } from '@/lib/tv-rotation'

/** The TV switches' API (app/api/admin/tv-rotation). */
export const TV_SCREENS_API = '/api/admin/tv-rotation'

/**
 * The switches as the server has them, re-read on mount and whenever the
 * tab is shown again. Also used by the events editor for its "On TV" pill.
 */
export function useTvScreens(initial: TvScreensState | null) {
  const [state, setState] = useState<TvScreensState | null>(initial)
  const [loadFailed, setLoadFailed] = useState(false)
  const busy = useRef(false)

  const reload = useCallback(async () => {
    if (busy.current) return
    try {
      const res = await fetch(TV_SCREENS_API, { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      const data = (await res.json()) as TvScreensState
      if (!busy.current) {
        setState(data)
        setLoadFailed(false)
      }
    } catch {
      setLoadFailed(true)
    }
  }, [])

  useEffect(() => {
    reload()
    const onShow = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
      window.removeEventListener('pageshow', onShow)
    }
  }, [reload])

  return { state, setState, loadFailed, busy, reload }
}

