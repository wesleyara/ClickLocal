import type { H3Event } from 'h3'
import { parseId } from './params'
import { parseReportBound, ReportQueryError } from './timeReport'

/** `from`/`to` (required, `YYYY-MM-DD` or ISO, `to` inclusive for a day) and an optional `boardId`. */
export function parseMetricsQuery(event: H3Event) {
  const query = getQuery<Record<string, string | undefined>>(event)
  const boardId = query.boardId === undefined ? undefined : parseId(query.boardId)
  if (boardId === null) throw createError({ statusCode: 400, statusMessage: 'invalid boardId' })
  if (!query.from || !query.to) throw createError({ statusCode: 400, statusMessage: 'from and to are required' })
  try {
    const range = { from: parseReportBound(query.from, 'from'), to: parseReportBound(query.to, 'to') }
    if (range.from >= range.to) throw new ReportQueryError('"from" must be before "to"')
    return { range, boardId }
  } catch (error) {
    if (error instanceof ReportQueryError) throw createError({ statusCode: 400, statusMessage: error.message })
    throw error
  }
}
