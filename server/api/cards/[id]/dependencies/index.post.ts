import { addDependency, DependencyError } from '../../../../services/dependencies'
import { parseId, requireIdParam } from '../../../../utils/params'

export default defineEventHandler(async (event) => {
  const cardId = requireIdParam(event)
  const body = await readBody<{ blockerId?: number }>(event)
  const blockerId = parseId(String(body?.blockerId ?? ''))
  if (blockerId === null) throw createError({ statusCode: 400, statusMessage: 'blockerId is required' })

  try {
    return await addDependency(cardId, blockerId)
  } catch (error) {
    if (error instanceof DependencyError) throw createError({ statusCode: 400, statusMessage: error.message })
    throw error
  }
})
