import type { DrinkData } from '@/lib/data'
import type { CocktailFeature } from '@/lib/cocktail-of-month'
import MenuBoardView from './MenuBoardView'
import OverflowGuard from './OverflowGuard'
import RefreshLoop from './RefreshLoop'
import { BOARD_FIT_SCRIPT } from './board-fit'
import styles from './menu-board.module.css'

/**
 * The whole TV screen: wordmark, columns, shrink-to-fit and overflow guard.
 *
 * ONE COPY, TWO ROUTES. /menu-board (the TV) and /admin/menu/preview (the
 * editor's "Preview TV board" and its crowding check) both render this, so
 * the preview cannot drift from what the TV shows: same markup, same
 * stylesheet, same fit script. The only difference is `refresh` -- the TV
 * reloads itself every 5 minutes, the preview never does.
 *
 * BOARD_FIT_SCRIPT must stay the board's first child (it hides the board
 * while it is still being parsed; see board-fit.ts).
 */
export default function BoardScreen({
  drinks,
  qrSvg,
  feature,
  refresh,
}: {
  drinks: Record<string, DrinkData[]>
  qrSvg: string | null
  feature: CocktailFeature | null
  /** The TV's 5-minute self-reload. Off for the admin preview. */
  refresh: boolean
}) {
  return (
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
  )
}
