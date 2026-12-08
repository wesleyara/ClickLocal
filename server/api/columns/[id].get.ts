import { db } from '../../utils/db'
import { requireIdParam } from '../../utils/params'

export default defineEventHandler(async (event) => {
  const column = await db.boardColumn.findUnique({ where: { id: requireIdParam(event) } })
  if (!column) throw createError({ statusCode: 404, statusMessage: 'Column not found' })
  return column
})
