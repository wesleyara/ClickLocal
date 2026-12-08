import { db } from '../utils/db'
import { openBlockersByCard } from './dependencies'
import { pickNextTasks } from '../utils/nextTask'

/**
 * Next tasks to pick up on a board: cards in "todo" columns, not archived and not blocked, most urgent first, then by
 * board order (column, then position in it). Cards with open subtask cards still count; the agent decides.
 */
export async function nextTasks(boardId: number, limit = 1) {
  const cards = await db.card.findMany({
    where: { archived: false, column: { boardId, category: 'todo' } },
    select: {
      id: true,
      title: true,
      priority: true,
      dueDate: true,
      parentId: true,
      position: true,
      columnId: true,
      column: { select: { name: true, position: true } }
    }
  })
  const blockers = await openBlockersByCard(cards.map(c => c.id))
  const ranked = pickNextTasks(cards.map(({ column, ...card }) => ({
    ...card,
    columnName: column.name,
    columnPosition: column.position,
    blockedBy: blockers.get(card.id) ?? []
  })))
  const blockedCount = cards.length - ranked.length
  return {
    tasks: ranked.slice(0, limit).map(({ columnPosition: _p, position: _q, blockedBy: _b, ...task }) => task),
    available: ranked.length,
    blocked: blockedCount
  }
}
