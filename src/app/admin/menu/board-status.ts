/**
 * Shared between /admin/menu/preview (which writes the board's status into
 * the page) and the editor's TV board status (which reads it from a hidden
 * iframe). Client-safe: plain data only.
 */

/** Fired on window by the menu editor after every successful save. */
export const MENU_SAVED_EVENT = 'menu-saved'

export function announceMenuSaved(): void {
  try {
    window.dispatchEvent(new Event(MENU_SAVED_EVENT))
  } catch {
    // A status line must never break a save.
  }
}

/** id of the JSON <script> the preview writes next to the board. */
export const BOARD_INFO_ID = 'board-info'

/**
 * Why column 1 is the Saloon Cocktails list instead of the Cocktail of the
 * Month. Null when the feature is showing.
 *  - hidden:  the pick is a hidden drink
 *  - moved:   the pick is live but no longer in Saloon Cocktails
 *  - missing: the pick no longer exists (or could not be looked up)
 */
export type BoardFallback = { pick: string | null; why: 'hidden' | 'moved' | 'missing' } | null

export type BoardInfo = {
  fallback: BoardFallback
  /** Shows or weekly specials are posted, so the TV rotates through more
   *  screens than the menu; the status waits for them to be fitted too. */
  rotation: boolean
}
