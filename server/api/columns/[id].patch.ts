import { updateColumn, type ColumnPatch } from '../../services/columns'
import { requireIdParam } from '../../utils/params'
import { isColumnCategory } from '../../../shared/utils/workflow'

export default defineEventHandler(async (event) => {
  const id = requireIdParam(event)
  const body = await readBody<ColumnPatch>(event) ?? {}

  if (body.category !== undefined && !isColumnCategory(body.category)) {
    throw createError({ statusCode: 400, statusMessage: 'category must be todo, doing or done' })
  }
  if (body.wipLimit !== undefined && body.wipLimit !== null && !(Number.isSafeInteger(body.wipLimit) && body.wipLimit > 0)) {
    throw createError({ statusCode: 400, statusMessage: 'wipLimit must be a positive integer or null' })
  }

  try {
    return await updateColumn(id, body)
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Column not found' })
  }
})
