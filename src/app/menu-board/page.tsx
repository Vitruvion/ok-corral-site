import type { Metadata } from 'next'
import { getCocktailOfMonth, getDrinks } from '@/lib/queries'
import { getBoardQrSvg } from './qr'
import BoardScreen from './BoardScreen'
import { getBoardRotation } from './board-data'

/**
 * /menu-board — the TV display.
 *
 * Built for a 3840x2160 panel read from across the room: one viewport, no
 * scroll, everything sized in vw so it scales to whatever screen is bolted to
 * the wall. Renders outside the site chrome by simply not using ClientShell,
 * which is where Topbar/Footer/ProgressRail/CartDrawer actually live.
 *
 * Column placement and the board-only exclusion list live in
 * ./board-columns (COLUMN_MAP, BOARD_EXCLUDED_CATEGORIES). Column 1 is the
 * Cocktail of the Month (lib/cocktail-of-month.ts), or the full Saloon
 * Cocktails list when that can't be shown.
 *
 * When shows or weekly specials are posted, the board also rotates through a
 * Shows and an Every Week screen (BoardRotation.tsx, timings in
 * BOARD_TIMINGS, lib/tv-board.ts), read with the website's own queries.
 */

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Menu Board — The OK Corral',
  robots: { index: false, follow: false },
}

export default async function MenuBoardPage() {
  // All resolved server-side; the QR is inlined into the HTML so the panel
  // needs no network of its own. A failed query throws, so ISR keeps the
  // last good board.
  const [drinks, qrSvg, feature, rotation] = await Promise.all([
    getDrinks(),
    getBoardQrSvg(),
    getCocktailOfMonth(),
    getBoardRotation(),
  ])

  return <BoardScreen drinks={drinks} qrSvg={qrSvg} feature={feature} rotation={rotation} refresh />
}
