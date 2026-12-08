export interface LastBoard {
  id: number
  name: string
  /** Board path with its query (view, filters), without the open card. */
  path: string
}

/**
 * The board that was open last, kept in a cookie so the server already renders the
 * "back to board" button on reports, settings, docs and card pages.
 */
export function useLastBoard() {
  return useCookie<LastBoard | null>('last-board', {
    default: () => null,
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax'
  })
}
