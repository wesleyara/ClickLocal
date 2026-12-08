import { CardInputError, createCard } from '../../services/cards'
import { CardFieldError, parseCardFields } from '../../utils/cardInput'

export default defineEventHandler(async (event) => {
  const body = await readBody<Record<string, unknown>>(event) ?? {}

  if (typeof body.title !== 'string' || !body.title.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'columnId and title are required' })
  }

  try {
    const { columnId, ...fields } = parseCardFields(body)
    if (!columnId) throw new CardFieldError('columnId and title are required')
    return await createCard(columnId, { title: body.title, ...fields })
  } catch (error) {
    if (error instanceof CardFieldError || error instanceof CardInputError) {
      throw createError({ statusCode: 400, statusMessage: error.message })
    }
    throw error
  }
})
