import { CardInputError, createChildCard } from '../../../../services/cards'
import { CardFieldError, parseCardFields } from '../../../../utils/cardInput'
import { requireIdParam } from '../../../../utils/params'

export default defineEventHandler(async (event) => {
  const parentId = requireIdParam(event)
  const body = await readBody<Record<string, unknown>>(event) ?? {}

  if (typeof body.title !== 'string' || !body.title.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'title is required' })
  }

  try {
    return await createChildCard(parentId, { title: body.title, ...parseCardFields(body) })
  } catch (error) {
    if (error instanceof CardFieldError || error instanceof CardInputError) {
      throw createError({ statusCode: 400, statusMessage: error.message })
    }
    if (error instanceof Error && error.message === 'Parent card not found') {
      throw createError({ statusCode: 404, statusMessage: error.message })
    }
    throw error
  }
})
