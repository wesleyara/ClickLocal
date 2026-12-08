import { getDashboard } from '../../services/metrics'

/** `since` (ISO instant) is the start of the week in the browser's timezone; defaults to the server's Monday. */
export default defineEventHandler((event) => {
  const { since } = getQuery<{ since?: string }>(event)
  if (since === undefined) return getDashboard()
  const date = new Date(since)
  if (Number.isNaN(date.getTime())) throw createError({ statusCode: 400, statusMessage: 'invalid since' })
  return getDashboard(date)
})
