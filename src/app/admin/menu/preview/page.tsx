import type { Metadata } from 'next'
import { getCocktailOfMonth, getDrinks } from '@/lib/queries'
import { listDrinks } from '@/lib/admin/drinks-repo'
import { getCocktailSetting } from '@/lib/admin/cocktail-repo'
import { COCKTAIL_CATEGORY, DEFAULT_COCKTAIL } from '@/lib/cocktail-of-month'
import { requireAdminPage } from '@/lib/admin/guard'
import { getBoardQrSvg } from '../../../menu-board/qr'
import BoardScreen from '../../../menu-board/BoardScreen'
import { getBoardRotation } from '../../../menu-board/board-data'
import { BOARD_INFO_ID, type BoardFallback, type BoardInfo } from '../board-status'

/**
 * /admin/menu/preview -- the TV board exactly as /menu-board renders it,
 * from the database as it is right now.
 *
 * Same BoardScreen, stylesheet and shrink-to-fit script as the TV; the
 * differences are only that it is never cached (an edit shows on the next
 * load, not after ISR's 5 minutes) and it never reloads itself. Admin only:
 * middleware refuses the door role and signed-out requests, and the page
 * checks again.
 *
 * Used by /admin/menu twice: a hidden 1920x1080 iframe reads the fit scale
 * the board settles on (data-fit) -- for every screen the TV rotates
 * through -- and "Preview TV board" shows it scaled to the screen, with
 * buttons to step through those screens (window.__boardScreens). It sizes itself to its own viewport like the TV, so opened
 * directly in a narrow window it is only a rough view.
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'TV board preview — OK Corral',
  robots: { index: false, follow: false },
}

/** Why the Cocktail of the Month is not showing, for the editor's status line. */
async function fallbackReason(): Promise<BoardFallback> {
  try {
    const [setting, drinks] = await Promise.all([getCocktailSetting(), listDrinks()])
    const pick = drinks.find(d => (setting ? d.id === setting.drink_id : d.name === DEFAULT_COCKTAIL.name))
    if (!pick) return { pick: null, why: 'missing' }
    if (!pick.active) return { pick: pick.name, why: 'hidden' }
    if (pick.category !== COCKTAIL_CATEGORY) return { pick: pick.name, why: 'moved' }
    return { pick: pick.name, why: 'missing' }
  } catch {
    return { pick: null, why: 'missing' }
  }
}

export default async function MenuBoardPreviewPage() {
  requireAdminPage('/admin/menu/preview')

  const [drinks, qrSvg, feature, rotation] = await Promise.all([
    getDrinks(),
    getBoardQrSvg(),
    getCocktailOfMonth(),
    getBoardRotation(),
  ])
  const info: BoardInfo = {
    fallback: feature ? null : await fallbackReason(),
    rotation: rotation.shows.length > 0 || rotation.weekly.length > 0,
  }

  return (
    <>
      <BoardScreen drinks={drinks} qrSvg={qrSvg} feature={feature} rotation={rotation} refresh={false} />
      {/* Read by the editor's status line. Not rendered. '<' is escaped so a
          drink name can never close the script element. */}
      <script
        type="application/json"
        id={BOARD_INFO_ID}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(info).replace(/</g, '\\u003c') }}
      />
    </>
  )
}
