'use client'

import { useState } from 'react'
import { TV_MAX_SHOWS } from '@/lib/tv-board'
import { type TvRotation, type TvScreensState } from '@/lib/tv-rotation'
import { announceMenuSaved } from './menu/board-status'
import { TV_SCREENS_API, useTvScreens } from './use-tv-screens'
import { TvPreview } from './menu/TvBoard'
import styles from './tv-screens.module.css'

/**
 * "TV board" switches: whether the TV behind the bar may show its Upcoming
 * Shows and Every Week screens (lib/tv-rotation.ts). ONE component, used on
 * the /admin dashboard and on /admin/menu beside the TV status -- both read
 * and write the same site_settings row through /api/admin/tv-rotation.
 *
 * Each switch saves on its own, like the editors' per-row saves. The pair
 * is always sent together, so the stored row is never half-written.
 *
 * KEPT IN STEP. The page passes what it loaded; the switches then re-read
 * the server on mount, whenever the tab comes back into view, and after
 * every save -- so flipping a switch on the dashboard and then opening
 * /admin/menu (or coming back to a tab left open) shows the same state,
 * whatever Next's client cache kept.
 *
 * After a save, announceMenuSaved() makes /admin/menu's TV status measure
 * the board again: it only counts screens that are switched on.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function stateLine(on: boolean, posted: number, kind: 'shows' | 'weekly'): string {
  if (!on) return 'Off'
  if (posted === 0) return 'On · nothing posted, so it won’t appear'
  if (kind === 'weekly') return `On · ${plural(posted, 'weekly special', 'weekly specials')} posted`
  const shows = `On · ${plural(posted, 'show', 'shows')} posted`
  return posted > TV_MAX_SHOWS ? `${shows}, the next ${TV_MAX_SHOWS} on the TV` : shows
}

type Msg = { kind: 'ok' | 'error'; text: string } | null

export default function TvScreens({
  initial,
  showPreview = false,
}: {
  initial: TvScreensState | null
  /** The dashboard has no TV status of its own, so it gets the preview button here. */
  showPreview?: boolean
}) {
  const { state, setState, loadFailed, busy } = useTvScreens(initial)
  const [saving, setSaving] = useState<keyof TvRotation | null>(null)
  const [msg, setMsg] = useState<Msg>(null)
  const [previewOpen, setPreviewOpen] = useState(false)

  const flip = async (key: keyof TvRotation) => {
    if (!state || saving) return
    const before = state
    const next: TvRotation = { ...state.setting, [key]: !state.setting[key] }
    busy.current = true
    setSaving(key)
    setMsg(null)
    setState({ ...state, setting: next })
    try {
      const res = await fetch(TV_SCREENS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || `Could not save (${res.status}).`)
      setState(data as TvScreensState)
      setMsg({ kind: 'ok', text: 'Saved. The TV updates within 5 minutes.' })
      announceMenuSaved()
    } catch (err) {
      setState(before)
      setMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Could not save.' })
    } finally {
      busy.current = false
      setSaving(null)
    }
  }

  const rows: { key: keyof TvRotation; label: string }[] = [
    { key: 'shows', label: 'Upcoming Shows screen' },
    { key: 'weekly', label: 'Every Week screen' },
  ]

  return (
    <section className={styles.card} aria-label="TV board screens" data-tv-screens>
      <div className={styles.head}>
        <div>
          <span className={styles.kicker}>◆ TV board</span>
          <p className={styles.intro}>Screens the TV shows between the menu.</p>
        </div>
        {showPreview && (
          <button type="button" className={styles.previewBtn} onClick={() => setPreviewOpen(true)}>
            Preview TV board
          </button>
        )}
      </div>

      {!state && (
        <p className={styles.note}>{loadFailed ? 'Couldn’t load the TV switches. Reload to try again.' : 'Loading…'}</p>
      )}

      {state &&
        rows.map(r => {
          const on = state.setting[r.key]
          return (
            <button
              key={r.key}
              type="button"
              role="switch"
              aria-checked={on}
              className={on ? `${styles.row} ${styles.rowOn}` : styles.row}
              onClick={() => flip(r.key)}
              disabled={saving !== null}
              aria-busy={saving === r.key}
              data-tv-switch={r.key}
            >
              <span className={styles.text}>
                <span className={styles.label}>{r.label}</span>
                <span className={styles.state} data-tv-switch-state>
                  {saving === r.key ? 'Saving…' : stateLine(on, state.posted[r.key], r.key)}
                </span>
              </span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.thumb} />
              </span>
            </button>
          )
        })}

      <p
        className={msg?.kind === 'error' ? `${styles.msg} ${styles.msgError}` : styles.msg}
        role="status"
        aria-live="polite"
        data-tv-switch-msg
      >
        {msg?.text ?? ''}
      </p>

      {previewOpen && <TvPreview onClose={() => setPreviewOpen(false)} />}
    </section>
  )
}
