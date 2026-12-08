/** Header the MCP server (or any agent) sends to say who is making a change, e.g. "claude-code/ClickLocal". */
export const ACTOR_HEADER = 'x-clicklocal-actor'

/** Trimmed, single-line, at most 80 chars; empty means "the user". */
export function normalizeActor(raw: string | null | undefined): string | null {
  if (!raw) return null
  // The MCP sends it percent-encoded, since header values can't carry non-ASCII text.
  try {
    raw = decodeURIComponent(raw)
  } catch {
    // not encoded: keep as is
  }
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80)
  return clean || null
}

/**
 * Actor of the request being handled: null when the change comes from the web UI (the user), the agent's name when it
 * comes through the MCP. Relies on Nitro's async context, so it also works deep inside services; outside a request
 * (timers, tests) it is null.
 */
export function currentActor(): string | null {
  try {
    return normalizeActor(getHeader(useEvent(), ACTOR_HEADER))
  } catch {
    return null
  }
}
