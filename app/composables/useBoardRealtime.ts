/** True while a card or column is being dragged; remote refreshes wait until it ends. */
export function useBoardDragging() {
  return useState('board-dragging', () => false)
}

/** Bumped on every remote change, so open modals can refetch their card. */
export function useRemoteChangeTick() {
  return useState('remote-change-tick', () => 0)
}

/**
 * The card a write touched, when one card's board summary is all it can change
 * (`/api/cards/12`, `/api/cards/12/tags`, ...). Anything else — new cards, reorders, columns,
 * subtasks or timers by their own id — needs a full refetch, so it returns null.
 */
export function cardIdFromChange(change: { path?: string }): number | null {
  // `/api/cards/12/children` (new child) also lands here: it changes card 12's child counts.
  const match = /^\/api\/cards\/(\d+)(?:\/|$)/.exec(change.path ?? '')
  return match ? Number(match[1]) : null
}

/**
 * Subscribes to the server's change stream (/api/events) and keeps the board in sync with
 * writes made elsewhere — other tabs, the MCP server, Azure DevOps sync.
 */
export function useBoardRealtime(boardId: number) {
  const store = useBoardStore()
  const dragging = useBoardDragging()
  const tick = useRemoteChangeTick()
  const clientId = useClientId()

  let source: EventSource | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending = false
  let wasOpen = false
  // What the next flush has to do: patch these cards, or (fullReload) refetch the whole board.
  let fullReload = false
  const changedCards = new Set<number>()

  async function flush() {
    if (dragging.value) {
      pending = true
      return
    }
    pending = false
    const ids = [...changedCards]
    const reload = fullReload || ids.length > 50
    changedCards.clear()
    fullReload = false
    try {
      if (reload) await store.loadBoard(boardId, { highlight: true })
      else await store.patchCards(ids, { highlight: true })
      tick.value++
    } catch {
      // transient failure (e.g. server restarting): fall back to a full refetch on the next event
      fullReload = true
    }
  }

  function schedule(change?: { path?: string }) {
    const cardId = change ? cardIdFromChange(change) : null
    if (cardId === null) fullReload = true
    else changedCards.add(cardId)
    clearTimeout(timer)
    timer = setTimeout(flush, 250)
  }

  function connect() {
    source = new EventSource('/api/events')
    source.addEventListener('open', () => {
      // reconnecting after a drop: we may have missed events
      if (wasOpen) schedule()
      wasOpen = true
    })
    source.addEventListener('change', (message) => {
      let change: { clientId: string | null, path?: string } | undefined
      try {
        change = JSON.parse((message as MessageEvent<string>).data)
        if (change?.clientId === clientId) return
      } catch {
        // malformed payload: refresh everything
      }
      schedule(change)
    })
  }

  watch(dragging, (value) => {
    if (!value && pending) schedule()
  })

  onMounted(connect)
  onBeforeUnmount(() => {
    clearTimeout(timer)
    source?.close()
  })
}
