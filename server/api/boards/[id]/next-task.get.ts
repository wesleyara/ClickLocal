import { nextTasks } from '../../../services/nextTask'
import { requireIdParam } from '../../../utils/params'

export default defineEventHandler((event) => {
  const boardId = requireIdParam(event)
  const limit = Number(getQuery(event).limit ?? 1)
  return nextTasks(boardId, Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 20) : 1)
})
