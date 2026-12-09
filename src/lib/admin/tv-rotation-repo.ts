import { fetchEvents, fetchRecurring } from '@/lib/queries'
import { selectTvShows } from '@/lib/tv-board'
import {
  TV_ROTATION_KEY,
  parseTvRotation,
  type TvPosted,
  type TvRotation,
  type TvScreensState,
} from '@/lib/tv-rotation'
import { serviceClient } from './drinks-repo'

/**
 * Admin-side access to the TV board's screen switches (lib/tv-rotation.ts).
 * site_settings has a public READ policy and no public write policy, so the
 * write goes through the service role -- this file and
 * /api/admin/tv-rotation are the only path that changes it. Same table,
 * same upsert as the Cocktail of the Month (cocktail-repo.ts), so it needs
 * nothing that is not already in place.
 */

/** The switches as stored, both on when there is no row. */
export async function getTvRotationSetting(): Promise<TvRotation> {
  const sb = serviceClient()
  const { data, error } = await sb.from('site_settings').select('value').eq('key', TV_ROTATION_KEY).maybeSingle()
  if (error) throw new Error(error.message)
  return parseTvRotation(data?.value)
}

/** Insert or replace the one row. */
export async function saveTvRotationSetting(value: TvRotation): Promise<void> {
  const sb = serviceClient()
  const { error } = await sb
    .from('site_settings')
    .upsert({ key: TV_ROTATION_KEY, value: { shows: value.shows, weekly: value.weekly } }, { onConflict: 'key' })
  if (error) throw new Error(error.message)
}

/**
 * What is posted for each screen, read with the website's own queries --
 * the ones the board uses -- so "2 shows posted" means the shows the TV
 * would pick from: active, venue day not over.
 */
export async function getTvPosted(now: Date = new Date()): Promise<TvPosted> {
  const [events, recurring] = await Promise.all([fetchEvents(), fetchRecurring()])
  return {
    shows: selectTvShows(events.map((e, i) => ({ ...e, sort_order: i })), now, Infinity).length,
    weekly: recurring.length,
  }
}

export async function getTvScreensState(): Promise<TvScreensState> {
  const [setting, posted] = await Promise.all([getTvRotationSetting(), getTvPosted()])
  return { setting, posted }
}
