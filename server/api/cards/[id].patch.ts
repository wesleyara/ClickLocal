import { updateCard } from '../../services/cards'
import type { CardFieldError } from '../../utils/cardInput'
import { parseCardFields } from '../../utils/cardInput'
import { requireIdParam } from '../../utils/params'

export default defineEventHandler(async (event) => {
  const id = requireIdParam(event)
  const body = await readBody<Record<string, unknown>>(event) ?? {}

  let fields
  try {
    const { tagIds: _ignored, ...parsed } = parseCardFields(body)
    fields = parsed
  } catch (error) {
    throw createError({ statusCode: 400, statusMessage: (error as CardFieldError).message })
  }

  const patch = {
    ...fields,
    ...(typeof body.title === 'string' ? { title: body.title } : {}),
    ...(typeof body.position === 'number' ? { position: body.position } : {}),
    ...(typeof body.archived === 'boolean' ? { archived: body.archived } : {})
  }

  try {
    return await updateCard(id, patch)
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Card not found' })
  }
})
