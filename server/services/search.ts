import type { Prisma } from '@prisma/client'
import { db } from '../utils/db'
import { openBlockersByCard } from './dependencies'
import { priorityRank, type CardPriority, type ColumnCategory } from '../../shared/utils/workflow'

export type DueFilter = 'overdue' | 'today' | 'week' | 'none' | 'any'

export interface CardSearchQuery {
  /** Free text over title, description and comments; `#123`/`123` also matches the card id. */
  q?: string
  boardId?: number
  columnId?: number
  category?: ColumnCategory
  priorities?: CardPriority[]
  tagIds?: number[]
  tagNames?: string[]
  blocked?: boolean
  due?: DueFilter
  parentId?: number
  includeArchived?: boolean
  /** Boards left out (e.g. the Azure DevOps board when searching from the MCP). */
  excludeBoardIds?: number[]
  sort?: 'updated' | 'priority' | 'due'
  limit?: number
  offset?: number
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function dueWhere(due: DueFilter | undefined, now: Date): Prisma.CardWhereInput {
  const today = startOfDay(now)
  const tomorrow = new Date(today.getTime() + 86400000)
  switch (due) {
    case 'overdue': return { dueDate: { lt: today }, column: { category: { not: 'done' } } }
    case 'today': return { dueDate: { gte: today, lt: tomorrow } }
    case 'week': return { dueDate: { gte: today, lt: new Date(today.getTime() + 7 * 86400000) } }
    case 'none': return { dueDate: null }
    case 'any': return { dueDate: { not: null } }
    default: return {}
  }
}

/** Card search across every board, shared by the MCP (clicklocal_search_cards) and the app's card pickers. */
export async function searchCards(query: CardSearchQuery, now = new Date()) {
  const and: Prisma.CardWhereInput[] = []

  const text = query.q?.trim()
  if (text) {
    const idMatch = /^#?(\d{1,9})$/.exec(text)
    and.push({
      OR: [
        ...(idMatch ? [{ id: Number(idMatch[1]) }] : []),
        { title: { contains: text } },
        { description: { contains: text } },
        { comments: { some: { body: { contains: text } } } }
      ]
    })
  }
  if (!query.includeArchived) and.push({ archived: false })
  if (query.boardId) and.push({ column: { boardId: query.boardId } })
  if (query.excludeBoardIds?.length) and.push({ column: { boardId: { notIn: query.excludeBoardIds } } })
  if (query.columnId) and.push({ columnId: query.columnId })
  if (query.category) and.push({ column: { category: query.category } })
  if (query.priorities?.length) and.push({ priority: { in: query.priorities } })
  if (query.tagIds?.length) and.push({ tags: { some: { tagId: { in: query.tagIds } } } })
  if (query.tagNames?.length) and.push({ tags: { some: { tag: { name: { in: query.tagNames } } } } })
  if (query.parentId) and.push({ parentId: query.parentId })
  and.push(dueWhere(query.due, now))

  const rows = await db.card.findMany({
    where: { AND: and },
    select: {
      id: true,
      title: true,
      columnId: true,
      parentId: true,
      priority: true,
      dueDate: true,
      archived: true,
      position: true,
      updatedAt: true,
      column: { select: { name: true, color: true, category: true, position: true, boardId: true, board: { select: { name: true } } } },
      tags: { select: { tag: { select: { id: true, name: true, color: true } } } }
    }
  })

  const blockers = await openBlockersByCard(rows.map(r => r.id))
  let cards = rows.map(({ column, tags, position: _position, ...card }) => ({
    ...card,
    boardId: column.boardId,
    boardName: column.board.name,
    columnName: column.name,
    columnColor: column.color,
    category: column.category,
    tags: tags.map(t => t.tag),
    blockedBy: blockers.get(card.id) ?? []
  }))
  if (query.blocked !== undefined) cards = cards.filter(c => (c.blockedBy.length > 0) === query.blocked)

  const sort = query.sort ?? 'updated'
  cards.sort((a, b) => {
    if (sort === 'priority') {
      const diff = priorityRank(b.priority) - priorityRank(a.priority)
      if (diff) return diff
    }
    if (sort === 'due') {
      const ad = a.dueDate?.getTime() ?? Infinity
      const bd = b.dueDate?.getTime() ?? Infinity
      if (ad !== bd) return ad - bd
    }
    return b.updatedAt.getTime() - a.updatedAt.getTime()
  })

  const offset = Math.max(0, query.offset ?? 0)
  const limit = Math.min(200, Math.max(1, query.limit ?? 50))
  return { total: cards.length, offset, limit, cards: cards.slice(offset, offset + limit) }
}
