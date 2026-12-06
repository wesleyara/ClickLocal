/** True while a card or column is being dragged; remote refreshes wait until it ends. */
export function useBoardDragging() {
  return useState('board-dragging', () => false)
}

/** Bumped on every remote change, so open modals can refetch their card. */
export function useRemoteChangeTick() {
  return useState('remote-change-tick', () => 0)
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

  async function flush() {
    if (dragging.value) {
      pending = true
      return
    }
    pending = false
    try {
      await store.loadBoard(boardId, { highlight: true })
      tick.value++
    } catch {
      // transient failure (e.g. server restarting); the next event or reconnect retries
    }
  }

  function schedule() {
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
      try {
        const change = JSON.parse((message as MessageEvent<string>).data) as { clientId: string | null }
        if (change.clientId === clientId) return
      } catch {
        // malformed payload: refresh anyway
      }
      schedule()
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
