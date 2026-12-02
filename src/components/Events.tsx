'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { type EventData, type RelatedLink, type RecurringEvent } from '@/lib/data'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import PosterImage from './PosterImage'
import { downloadIcs } from '@/lib/ics'
import { shareOrCopy } from '@/lib/share'
import { InstagramIcon, FacebookIcon, TikTokIcon } from './SocialIcons'
import TicketPurchase from './TicketPurchase'
import styles from './Events.module.css'


type Props = {
  events?: EventData[]
  recurring?: RecurringEvent[]
}

// Events and weekly specials always come from the caller now; there is
// no hardcoded fallback lineup to fall back TO. An empty list renders an
// empty section, which is honest, where a stale one would not be.
// `recurring` arrives already in order -- see fetchRecurring().
export default function Events({ events = [], recurring = [] }: Props = {}) {
  // Pick which row should be open on first render: an event explicitly
  // flagged featured, otherwise the soonest upcoming event so the list never
  // loads fully collapsed once a featured show ages out of the filtered set.
  // Lazy useState so this runs only on mount.
  const [openId, setOpenId] = useState<string>(() => {
    const featured = events.find(e => e.featured)
    if (featured) return featured.id
    return events[0]?.id ?? ''
  })

  // ?show=<slug>: a show's ticket page -- the link behind the TV board's
  // "Scan for tickets" QR (lib/tv-board.ts showTicketUrl). Opens that show
  // and brings it under the top bar once the fonts have settled (they move
  // the page). If its tickets would still be below the screen (a phone:
  // the poster comes first), the tickets go under the bar instead -- the
  // scan was to buy one. After mount only, so the server HTML is the same
  // for every visitor; an unknown or ended show just leaves the page as it is.
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})
  useEffect(() => {
    let id: string | null = null
    try {
      id = new URLSearchParams(window.location.search).get('show')
    } catch {}
    if (!id || !events.some(e => e.id === id)) return
    const slug = id
    setOpenId(slug)
    let cancelled = false
    const start = performance.now()
    const land = () => {
      if (cancelled) return
      const fonts = document.fonts
      if (fonts && fonts.status !== 'loaded' && performance.now() - start < 4000) {
        requestAnimationFrame(land)
        return
      }
      requestAnimationFrame(() => {
        const row = rowRefs.current[slug]
        if (cancelled || !row) return
        const css = getComputedStyle(document.documentElement)
        const bar = parseFloat(css.getPropertyValue('--topbar-h')) || 70
        const rowTop = row.getBoundingClientRect().top
        let top = rowTop + window.scrollY - bar - 20
        const buy = row.querySelector<HTMLElement>(`.${styles.expandActionsTicketed}`)
        if (buy) {
          const b = buy.getBoundingClientRect()
          if (b.bottom - rowTop + bar + 20 > window.innerHeight) top = b.top + window.scrollY - bar - 20
        }
        window.scrollTo({ top: Math.max(0, top), behavior: 'instant' as ScrollBehavior })
      })
    }
    requestAnimationFrame(land)
    return () => { cancelled = true }
    // Mount only: the link is read once, as the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Full-size flyer for a weekly event, opened from its card thumbnail.
  const [poster, setPoster] = useState<{ src: string; name: string; size: RecurringEvent['poster_size'] } | null>(null)
  useEffect(() => {
    if (!poster) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPoster(null) }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [poster])

  // Single-slot toast for action feedback ("Link copied!", ".ics downloaded", etc.)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2000)
    return () => clearTimeout(t)
  }, [toast])

  const onAddToCalendar = (ev: EventData) => {
    const ok = downloadIcs(ev)
    setToast(ok ? 'Calendar file saved' : 'Could not generate calendar file')
  }

  const onShare = async (ev: EventData) => {
    // Always the site now. It used to prefer the Eventbrite listing,
    // which is no longer where tickets are sold.
    const url = typeof window !== 'undefined' ? window.location.origin + '#events' : ''
    const result = await shareOrCopy({
      title: `${ev.name} at The OK Corral`,
      text: ev.support ? `${ev.name} ${ev.support}` : ev.name,
      url,
    })
    if (result.kind === 'copied') setToast('Link copied!')
    else if (result.kind === 'failed') setToast('Couldn’t copy link')
    // 'shared' and 'canceled' → no toast (native UI already gave feedback)
  }

  return (
    <section className="section" id="events">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="section-label"><span className="section-num">What&apos;s On</span></span>
            <h2 className="section-title">
              Upcoming<br /><em>at the corral</em>
            </h2>
          </div>
          <p className="section-intro">
            No cover at the door, ever — unless it&apos;s a ticketed special. Always 21+.
          </p>
        </div>

        <div className={styles.list}>
          {events.map(ev => {
            const { day, month } = parseEventDate(ev.date)
            const isOpen = openId === ev.id

            return (
              <div key={ev.id} ref={el => { rowRefs.current[ev.id] = el }} className={`${styles.row} ${isOpen ? styles.rowOpen : ''}`} onClick={() => setOpenId(isOpen ? '' : ev.id)}>
                <div className={styles.rowInner}>
                  <div className={styles.date}>
                    <span className={styles.day}>{day}</span>
                    <span className={styles.month}>{month} · {ev.weekday}</span>
                  </div>
                  <div className={styles.info}>
                    <span className={styles.name}>{ev.name}</span>
                    <span className={styles.support}>
                      {linkify(ev.support, ev.related_links, 'support')}
                    </span>
                  </div>
                  <div className={styles.meta}>
                    <span><strong>{ev.time}</strong></span>
                    {ev.genre && <span>{ev.genre}</span>}
                    {ev.tickets && <span>{ev.tickets}</span>}
                  </div>
                  <button className={`btn btn-ghost ${styles.cta}`}>
                    {isOpen ? 'Close' : 'Details'}
                    <span className={`${styles.plus} ${isOpen ? styles.plusOpen : ''}`}>+</span>
                  </button>
                </div>

                {/* Mounted on open, gone on close, and never given a height:
                    the panel is always height:auto, sized by its content.
                    Nothing measures it, so nothing can lock it to a size
                    taken before the poster arrived -- and the poster's own
                    box is known before it arrives anyway (PosterImage). */}
                {isOpen && (
                  // No poster and no related-artist cards: no left column at
                  // all -- no grey box, no reserved space, no label.
                  <div className={`${styles.expand} ${!ev.poster_url && !ev.related_links?.length ? styles.expandSingle : ''}`}>
                    {(ev.poster_url || ev.related_links?.length) ? (
                    <div className={styles.expandLeft}>
                      {ev.poster_url && (
                        // Sized from the poster's own pixel size, read on
                        // the server: the box is exact before the image
                        // loads, so nothing below it moves when it arrives
                        // and an anchor jump lands where it should.
                        <PosterImage
                          src={ev.poster_url}
                          alt={`${ev.name} poster`}
                          label={`${ev.name} · Poster`}
                          size={ev.poster_size}
                          loading="eager"
                          className={styles.poster}
                        />
                      )}

                      {/* Related-artist sidebar — one card per related_links
                          entry. Entries with an image show the photo on the
                          left; entries without an image show a platform icon
                          (auto-detected from the URL host) so the layout stays
                          consistent. */}
                      {ev.related_links && ev.related_links.length > 0 && (
                        <div className={styles.related}>
                          {ev.related_links.map(link => (
                            <a
                              key={link.url}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={styles.relatedCard}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {link.image ? (
                                <div className={styles.relatedThumb}>
                                  <ImageOrPlaceholder
                                    src={link.image}
                                    alt={link.name}
                                    label={link.name}
                                    loading="lazy"
                                  />
                                </div>
                              ) : (
                                <div className={styles.relatedIcon} aria-hidden="true">
                                  <SocialGlyph url={link.url} />
                                </div>
                              )}
                              <div className={styles.relatedMeta}>
                                <span className={styles.relatedName}>{link.name}</span>
                                {link.role && (
                                  <span className={styles.relatedRole}>{link.role}</span>
                                )}
                              </div>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                    ) : null}

                    <div className={styles.expandRight}>
                      {/* No heading over nothing: a show saved without a
                          description shows no "About the night" at all. */}
                      {ev.description?.trim() && (
                        <>
                          <h4 className={styles.expandHeading}>◆ About the night</h4>
                          <p className={styles.expandDesc}>
                            {linkify(ev.description, ev.related_links, 'description')}
                          </p>
                        </>
                      )}

                      {/* Optional YouTube embed — lazy-loaded so it doesn't
                          block first paint for visitors who don't expand the
                          row. Sized to ~80% column width to keep some breathing
                          room next to the description. */}
                      {ev.youtube_url && (() => {
                        const id = youtubeIdFromUrl(ev.youtube_url)
                        if (!id) return null
                        return (
                          <div className={styles.video}>
                            <iframe
                              src={`https://www.youtube.com/embed/${id}`}
                              title={`${ev.name} on YouTube`}
                              loading="lazy"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                        )
                      })()}

                      {(() => {
                        const signup = ev.signup_url && (
                          <a
                            href={ev.signup_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-primary"
                            onClick={(e) => e.stopPropagation()}
                          >
                            Sign Up for the Contest →
                          </a>
                        )
                        const calendar = (
                          <button
                            className="btn btn-ghost"
                            onClick={(e) => { e.stopPropagation(); onAddToCalendar(ev) }}
                          >
                            Add to Calendar
                          </button>
                        )
                        const share = (
                          <button
                            className="btn btn-ghost"
                            onClick={(e) => { e.stopPropagation(); onShare(ev) }}
                          >
                            Share
                          </button>
                        )
                        /* Two states now, not three. Eventbrite is retired:
                           a show either sells tickets here or it is free
                           entry. There is deliberately no third path -- a
                           fallback link was how a show could end up selling
                           somewhere nobody was watching. */
                        return ev.tickets_on_sale ? (
                          // Ticketed: the purchase group (stepper + Get
                          // Tickets, with its price and Terms lines right
                          // under it) is the primary action; Add to Calendar
                          // and Share sit together beneath it, on the same
                          // left edge.
                          <div className={`${styles.expandActions} ${styles.expandActionsTicketed}`}>
                            <TicketPurchase
                              eventId={ev.id}
                              eventName={ev.name}
                              price={ev.ticket_price ?? null}
                              blurb={ev.ticket_blurb ?? null}
                            />
                            <div className={styles.secondaryActions}>
                              {signup}
                              {calendar}
                              {share}
                            </div>
                          </div>
                        ) : (
                          // Free entry: one row, as it has always been.
                          <div className={styles.expandActions}>
                            {signup}
                            <span
                              className={styles.freeBadge}
                              onClick={(e) => e.stopPropagation()}
                            >
                              ◆ Free Admission · No Cover
                            </span>
                            {calendar}
                            {share}
                          </div>
                        )
                      })()}
                      {ev.tags.length > 0 && (
                        <div className={styles.tags}>
                          {ev.tags.map(t => (
                            <span key={t} className={styles.tag}>◆ {t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}

          {events.length < 3 && (
            <div className={styles.comingSoon}>
              <span className={styles.comingSoonLabel}>◆ More shows coming soon</span>
              <p className={styles.comingSoonBody}>
                <em>New dates land every couple of weeks. Want a heads-up when they drop? Sign up for the bulletin at the bottom of the page.</em>
              </p>
            </div>
          )}
        </div>

        {/* Weekly Strip. Absent rather than an empty heading when the bar
            has hidden every weekly special. */}
        {recurring.length > 0 && (
          <div className={styles.weekly}>
            <div className={styles.weeklyHead}>
              <span className="section-label">Every Week</span>
              <span className={styles.weeklyLine} />
            </div>
            <div className={styles.weeklyGrid}>
              {recurring.map(r => (
                <div
                  key={r.id}
                  /* A card with a flyer spans the whole row — the 3-up grid is
                     far too narrow to sit a poster next to the text. */
                  className={`${styles.weeklyCard} ${r.poster_url ? styles.weeklyCardFeatured : ''}`}
                >
                  <div className={styles.weeklyCardLeft}>
                    <span className={styles.weeklyEvery}>Every</span>
                    <span className={styles.weeklyDay}>{r.day}</span>
                  </div>
                  <div className={styles.weeklyCardRight}>
                    <span className={styles.weeklyName}>{r.name}</span>
                    {r.support && <span className={styles.weeklySupport}>{r.support}</span>}
                    <span className={styles.weeklyMeta}>{[r.time, r.tickets].filter(Boolean).join(' · ')}</span>
                  </div>
                  {r.poster_url && (
                    <button
                      type="button"
                      className={styles.weeklyPoster}
                      onClick={() => setPoster({ src: r.poster_url as string, name: r.name, size: r.poster_size })}
                      aria-label={`View the ${r.name} poster`}
                    >
                      <PosterImage
                        src={r.poster_url}
                        alt={`${r.name} poster`}
                        label={r.name}
                        size={r.poster_size}
                        loading="lazy"
                        className={styles.weeklyPosterImg}
                      />
                      <span className={styles.weeklyPosterZoom} aria-hidden="true">⤢</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {poster && (
        <div
          className={styles.posterLightbox}
          role="dialog"
          aria-modal="true"
          aria-label={`${poster.name} poster`}
          onClick={() => setPoster(null)}
        >
          <button className={styles.posterClose} onClick={() => setPoster(null)} aria-label="Close poster">✕</button>
          <PosterImage
            src={poster.src}
            alt={`${poster.name} poster`}
            label={poster.name}
            size={poster.size}
            loading="eager"
            className={styles.lightboxImg}
            onClick={e => e.stopPropagation()}
          />
        </div>
      )}

      {toast && (
        <div className={styles.toast} role="status" aria-live="polite">
          ◆ {toast}
        </div>
      )}
    </section>
  )
}

/**
 * Parses an event's date string for display. Handles both formats:
 *   - "YYYY-MM-DD" (from Supabase) → would be interpreted as UTC midnight
 *     by the Date constructor, causing getDate() in negative-offset zones
 *     to roll back one day. We build the Date with explicit local args so
 *     "2026-06-25" stays June 25 regardless of viewer timezone.
 *   - "Month DD YYYY" (from data.ts) → constructor parses as local time
 *     already, so no special handling needed.
 */
function parseEventDate(s: string): { day: number; month: string } {
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const d = iso
    ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
    : new Date(s)
  return {
    day: d.getDate(),
    month: d.toLocaleString('en-US', { month: 'long' }),
  }
}

/**
 * Extracts the video ID from any common YouTube URL form:
 *   - https://www.youtube.com/watch?v=ID
 *   - https://youtu.be/ID
 *   - https://www.youtube.com/embed/ID
 *   - https://www.youtube.com/shorts/ID
 * Returns null if the URL isn't recognizably YouTube.
 */
function youtubeIdFromUrl(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase()
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const seg = u.pathname.replace(/^\//, '').split('/')[0]
      return seg || null
    }
    if (host.endsWith('youtube.com')) {
      if (u.pathname === '/watch') return u.searchParams.get('v')
      const m = u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)
      if (m) return m[1]
    }
  } catch {
    // fall through
  }
  return null
}

/**
 * Picks a platform icon to display in a related-link card when the entry
 * has no image. Returns a generic external-link arrow if the URL isn't
 * one of the recognized social platforms.
 */
function SocialGlyph({ url }: { url: string }) {
  let host = ''
  try { host = new URL(url).hostname.toLowerCase() } catch {}
  if (host.includes('instagram.com')) return <InstagramIcon />
  if (host.includes('facebook.com'))  return <FacebookIcon />
  if (host.includes('tiktok.com'))    return <TikTokIcon />
  return <span aria-hidden="true">→</span>
}

/**
 * Splits a string on any of the names in `links` and wraps the matching
 * portions in anchor tags. Plain text passes through untouched when no
 * links are supplied or no names match.
 *
 * `context` lets a link opt out of its first occurrence in the description
 * body via `skipFirstInDescription` — used for wordplay/pun mentions of a
 * brand that should not be linked. Has no effect on the support tagline.
 */
function linkify(
  text: string,
  links?: RelatedLink[],
  context: 'support' | 'description' = 'description',
): ReactNode {
  if (!text) return text
  if (!links || links.length === 0) return text
  const names = links.filter(l => l.name && text.includes(l.name))
  if (names.length === 0) return text
  const escaped = names.map(l => l.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const re = new RegExp(`(${escaped.join('|')})`, 'g')
  const parts = text.split(re)
  const seen: Record<string, number> = {}
  return parts.map((part, i) => {
    const link = links.find(l => l.name === part)
    if (!link) return part
    seen[part] = (seen[part] ?? 0) + 1
    if (
      link.skipFirstInDescription &&
      context === 'description' &&
      seen[part] === 1
    ) {
      return part
    }
    return (
      <a
        key={i}
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className={styles.descLink}
        onClick={(e) => e.stopPropagation()}
      >
        {part}
      </a>
    )
  })
}
