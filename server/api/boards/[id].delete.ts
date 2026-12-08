import { deleteBoard } from '../../services/boards'
import { requireIdParam } from '../../utils/params'

export default defineEventHandler(async (event) => {
  const id = requireIdParam(event)

  try {
    return { success: true, ...await deleteBoard(id) }
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Board not found' })
  }
})
