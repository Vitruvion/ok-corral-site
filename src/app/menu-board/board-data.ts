import { getImageProps } from 'next/image'
import { fetchEvents, fetchRecurring, getTvRotation } from '@/lib/queries'
import { withPosterSizes } from '@/lib/poster-size'
import { BRAND } from '@/lib/data'
import { dayName } from '@/lib/recurring'
import { TV_MAX_SHOWS, selectTvShows, showDateLabel, showTicketUrl } from '@/lib/tv-board'
import { qrSvgFor } from './qr'

/**
 * Everything the rotating screens show, read with the website's own
 * queries so the TV and the site can never disagree:
 *   - Shows: fetchEvents() -- active shows whose venue day has not ended,
 *     exactly the homepage's list.
 *   - Every Week: fetchRecurring() -- the active weekly specials, in the
 *     homepage's order.
 * Nothing here is entered anywhere new: whatever is posted at
 * /admin/events is on the TV -- unless that screen is switched off
 * (lib/tv-rotation.ts, switched at /admin). A switched-off screen gets no
 * data at all, so it never appears, and with both off the board takes the
 * same path as "nothing posted": the menu only, no rotation, no fades.
 *
 * The client (BoardRotation) picks the three soonest shows again with the
 * TV's own clock, so a show still drops at midnight, and "TONIGHT" turns
 * up, even though this page is cached for 5 minutes. A couple of extra
 * shows are sent so the screen is still full after one drops off.
 */

export type TvShowData = {
  /** The slug: the website's id for a show, and the availability key. */
  id: string
  name: string
  date: string
  sort_order: number
  dateLong: string
  dateShort: string
  /** "Doors 7 PM" / "Show 8 PM", or just the time. */
  timeLines: string[]
  /** "$15" when tickets are sold online, else "Free Admission". */
  price: string
  poster: { src: string; srcSet: string | null; w: number; h: number } | null
  /** Set only when tickets are on sale online: the QR to its ticket page. */
  tickets: { url: string; qrSvg: string } | null
}

export type TvWeeklyData = { id: string; day: string; dayName: string; name: string; support: string; time: string }

export type BoardRotationData = { shows: TvShowData[]; weekly: TvWeeklyData[] }

const money = (n: number) => `$${n.toFixed(n % 1 === 0 ? 0 : 2)}`

/** Optimised only where next.config allows it: local files and our own Storage. */
function optimisable(src: string): boolean {
  if (src.startsWith('/') && !src.startsWith('//')) return true
  try {
    return new URL(src).hostname === 'oqfjlsmsthcuamkncpfb.supabase.co'
  } catch {
    return false
  }
}

/**
 * The poster at the size it is shown, not the uploaded original: a srcset
 * through Next's image optimiser. The board sets `sizes` for the layout it
 * draws (one show, or two or three side by side), so the browser fetches
 * the smallest width that is still sharp -- on the 4K panel too.
 */
function posterFor(src: string | null | undefined, size: { w: number; h: number } | null | undefined): TvShowData['poster'] {
  if (!src) return null
  // No stored size: a 3:4 box, the poster contained inside it.
  const w = size?.w ?? 900
  const h = size?.h ?? 1200
  if (!optimisable(src)) return { src, srcSet: null, w, h }
  const { props } = getImageProps({ src, width: w, height: h, alt: '', sizes: '100vw', quality: 80 })
  return { src: props.src, srcSet: props.srcSet ?? null, w, h }
}

function timeLines(time: string, doors: string): string[] {
  const t = time.trim()
  const d = doors.trim()
  if (d && t && d.toLowerCase() !== t.toLowerCase()) return [`Doors ${d}`, `Show ${t}`]
  if (t) return [t]
  return d ? [`Doors ${d}`] : []
}

export async function getBoardRotation(): Promise<BoardRotationData> {
  const switches = await getTvRotation()
  const [events, recurring] = await Promise.all([
    switches.shows ? fetchEvents() : Promise.resolve([]),
    switches.weekly ? fetchRecurring() : Promise.resolve([]),
  ])
  // Server clock first (this page is cached for up to 5 minutes), the
  // TV's own clock again in BoardRotation. A couple more than the screen
  // holds, so it stays full when one drops off at midnight. sort_order is
  // the website's order, which breaks a tie between two shows on one day.
  const all = selectTvShows(
    events.map((e, i) => ({ ...e, sort_order: i })),
    new Date(),
    TV_MAX_SHOWS + 2
  )
  const sized = await withPosterSizes(all)

  const shows = await Promise.all(
    sized.map(async (e, i): Promise<TvShowData> => {
      const onSale = !!e.tickets_on_sale && typeof e.ticket_price === 'number' && e.ticket_price > 0
      const url = showTicketUrl(BRAND.siteUrl, e.id)
      const qrSvg = onSale ? await qrSvgFor(url) : null
      return {
        id: e.id,
        name: e.name,
        date: e.date,
        sort_order: i,
        dateLong: showDateLabel(e.date, 'long'),
        dateShort: showDateLabel(e.date, 'short'),
        timeLines: timeLines(e.time ?? '', e.doors ?? ''),
        price: onSale ? money(e.ticket_price as number) : 'Free Admission',
        poster: posterFor(e.poster_url, e.poster_size),
        tickets: onSale && qrSvg ? { url, qrSvg } : null,
      }
    })
  )

  const weekly = recurring.map(r => ({
    id: r.id,
    day: r.day,
    dayName: dayName(r.day),
    name: r.name,
    support: r.support ?? '',
    time: r.time ?? '',
  }))

  return { shows, weekly }
}
