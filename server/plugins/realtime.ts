import { getHeader, getResponseStatus } from 'h3'
import { emitChange } from '../utils/events'

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

/**
 * Every write — from the web UI or from the MCP server — goes through /api, so publishing a
 * change event once a successful mutating request has finished covers services, Azure DevOps
 * sync, backup import and uploads without touching each of them.
 */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('afterResponse', (event) => {
    if (!MUTATING.has(event.method)) return
    const path = event.path.split('?')[0] ?? ''
    if (!path.startsWith('/api/')) return
    if (getResponseStatus(event) >= 400) return
    emitChange({
      clientId: getHeader(event, 'x-client-id') ?? null,
      method: event.method,
      path,
      at: Date.now()
    })
  })
})
