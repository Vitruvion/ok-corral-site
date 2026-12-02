import type { DrinkData } from '@/lib/data'
import type { CocktailFeature } from '@/lib/cocktail-of-month'
import MenuBoardView from './MenuBoardView'
import OverflowGuard from './OverflowGuard'
import RefreshLoop from './RefreshLoop'
import BoardRotation from './BoardRotation'
import type { BoardRotationData } from './board-data'
import { BOARD_FIT_SCRIPT } from './board-fit'
import styles from './menu-board.module.css'

/**
 * The whole TV screen: wordmark, columns, shrink-to-fit and overflow guard.
 *
 * ONE COPY, TWO ROUTES. /menu-board (the TV) and /admin/menu/preview (the
 * editor's "Preview TV board" and its crowding check) both render this, so
 * the preview cannot drift from what the TV shows: same markup, same
 * stylesheet, same fit script. The only difference is `refresh` -- the TV
 * reloads itself every 5 minutes and rotates, the preview does neither (the
 * editor steps through its screens instead).
 *
 * ROTATION. When shows or weekly specials are posted, the Shows and Every
 * Week screens (BoardRotation) are laid over the menu and the TV rotates
 * between them. They are rendered after mount and are siblings of the menu,
 * not children, so the menu's HTML, fit and guard are untouched -- with
 * nothing posted, BoardRotation is not rendered at all.
 *
 * BOARD_FIT_SCRIPT must stay the board's first child (it hides the board
 * while it is still being parsed; see board-fit.ts).
 */
export default function BoardScreen({
  drinks,
  qrSvg,
  feature,
  rotation,
  refresh,
}: {
  drinks: Record<string, DrinkData[]>
  qrSvg: string | null
  feature: CocktailFeature | null
  /** What the rotating screens show (getBoardRotation); null = menu only. */
  rotation: BoardRotationData | null
  /** The TV's 5-minute self-reload and the rotation. Off for the admin preview. */
  refresh: boolean
}) {
  const rotates = !!rotation && (rotation.shows.length > 0 || rotation.weekly.length > 0)
  return (
    <>
    <main className={styles.board} data-board>
      <script dangerouslySetInnerHTML={{ __html: BOARD_FIT_SCRIPT }} />
      {refresh && <RefreshLoop />}
      <OverflowGuard />
      <header className={styles.header}>
        <span className={styles.markThe}>The</span>
        <span className={styles.markName}>O.K. Corral</span>
      </header>
      <MenuBoardView drinks={drinks} qrSvg={qrSvg} feature={feature} />
    </main>
    {rotates && <BoardRotation data={rotation} mode={refresh ? 'tv' : 'preview'} />}
    </>
  )
}
