import { isCardPriority, type CardPriority } from '../../shared/utils/workflow'

export class CardFieldError extends Error {}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

/** Validates the optional card fields shared by create and update; returns only the ones present. */
export function parseCardFields(body: Record<string, unknown>) {
  const out: {
    description?: string | null
    dueDate?: string | null
    priority?: CardPriority | null
    tagIds?: number[]
    columnId?: number
  } = {}

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== 'string') throw new CardFieldError('description must be a string')
    out.description = body.description
  }
  if (body.dueDate !== undefined) {
    if (body.dueDate !== null && (typeof body.dueDate !== 'string' || Number.isNaN(Date.parse(body.dueDate)))) {
      throw new CardFieldError('dueDate must be an ISO date or null')
    }
    out.dueDate = body.dueDate
  }
  if (body.priority !== undefined) {
    if (body.priority !== null && !isCardPriority(body.priority)) throw new CardFieldError('priority must be low, medium, high, urgent or null')
    out.priority = body.priority
  }
  if (body.tagIds !== undefined) {
    if (!Array.isArray(body.tagIds) || !body.tagIds.every(isPositiveInt)) throw new CardFieldError('tagIds must be an array of ids')
    out.tagIds = body.tagIds
  }
  if (body.columnId !== undefined) {
    if (!isPositiveInt(body.columnId)) throw new CardFieldError('columnId must be an id')
    out.columnId = body.columnId
  }
  return out
}
