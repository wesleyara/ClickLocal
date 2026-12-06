let clientId: string | undefined

/** Stable per-tab id, sent as x-client-id so the realtime stream can skip our own echoes. */
export function useClientId() {
  return clientId ??= crypto.randomUUID()
}
