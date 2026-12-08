import { getBoardCardSummaries } from '../../../services/boards'
import { requireIdParam } from '../../../utils/params'
import { parseIdList } from '../../../utils/timeReport'

/** `?ids=1,2,3`: board summaries of just these cards (used by the live board to patch instead of refetching). */
export default defineEventHandler(async (event) => {
  const boardId = requireIdParam(event)
  let ids: number[] | undefined
  try {
    ids = parseIdList(getQuery<{ ids?: string }>(event).ids)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'ids must be comma separated card ids' })
  }
  if (!ids?.length) throw createError({ statusCode: 400, statusMessage: 'ids is required' })
  if (ids.length > 100) throw createError({ statusCode: 400, statusMessage: 'at most 100 ids' })
  return getBoardCardSummaries(boardId, ids)
})
