import { searchCards, type DueFilter } from '../../services/search'
import { parseId } from '../../utils/params'
import { parseIdList } from '../../utils/timeReport'
import { isCardPriority, isColumnCategory } from '../../../shared/utils/workflow'

const DUE: DueFilter[] = ['overdue', 'today', 'week', 'none', 'any']
const SORT = ['updated', 'priority', 'due'] as const

function optionalId(raw: string | undefined, name: string) {
  if (raw === undefined || raw === '') return undefined
  const id = parseId(raw)
  if (id === null) throw createError({ statusCode: 400, statusMessage: `invalid ${name}` })
  return id
}

function list(raw: string | undefined) {
  return raw ? raw.split(',').map(s => s.trim()).filter(Boolean) : undefined
}

function bool(raw: string | undefined) {
  if (raw === undefined || raw === '') return undefined
  return raw === 'true' || raw === '1'
}

export default defineEventHandler(async (event) => {
  const query = getQuery<Record<string, string | undefined>>(event)

  const priorities = list(query.priority)
  if (priorities && !priorities.every(isCardPriority)) {
    throw createError({ statusCode: 400, statusMessage: 'priority must be low, medium, high or urgent (comma separated)' })
  }
  if (query.category && !isColumnCategory(query.category)) {
    throw createError({ statusCode: 400, statusMessage: 'category must be todo, doing or done' })
  }
  if (query.due && !DUE.includes(query.due as DueFilter)) {
    throw createError({ statusCode: 400, statusMessage: `due must be one of ${DUE.join(', ')}` })
  }
  if (query.sort && !(SORT as readonly string[]).includes(query.sort)) {
    throw createError({ statusCode: 400, statusMessage: `sort must be one of ${SORT.join(', ')}` })
  }

  let tagIds: number[] | undefined
  let excludeBoardIds: number[] | undefined
  try {
    tagIds = parseIdList(query.tagIds)
    excludeBoardIds = parseIdList(query.excludeBoardIds)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'tagIds and excludeBoardIds must be comma separated ids' })
  }

  return searchCards({
    q: query.q,
    boardId: optionalId(query.boardId, 'boardId'),
    columnId: optionalId(query.columnId, 'columnId'),
    parentId: optionalId(query.parentId, 'parentId'),
    category: query.category as never,
    priorities: priorities as never,
    tagIds,
    tagNames: list(query.tags),
    blocked: bool(query.blocked),
    due: query.due as DueFilter | undefined,
    includeArchived: bool(query.includeArchived),
    excludeBoardIds,
    sort: query.sort as never,
    limit: query.limit ? Number(query.limit) || undefined : undefined,
    offset: query.offset ? Number(query.offset) || undefined : undefined
  })
})
