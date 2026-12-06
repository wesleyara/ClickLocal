export interface ChangeEvent {
  /** Client that made the change (x-client-id header), so it can skip its own echo. */
  clientId: string | null
  method: string
  path: string
  at: number
}

type Listener = (event: ChangeEvent) => void

declare global {

  var __clickLocalListeners: Set<Listener> | undefined
}

// Kept on globalThis so dev HMR doesn't create a second, disconnected bus.
const listeners = globalThis.__clickLocalListeners ??= new Set<Listener>()

export function subscribeChanges(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function emitChange(event: ChangeEvent) {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // a broken subscriber must never affect the request that triggered the event
    }
  }
}
