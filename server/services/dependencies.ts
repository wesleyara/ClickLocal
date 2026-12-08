import { logActivity } from '../utils/activity'
import { db } from '../utils/db'
import { categoryRank } from '../../shared/utils/workflow'

export class DependencyError extends Error {}

const cardSummary = {
  id: true,
  title: true,
  archived: true,
  columnId: true,
  priority: true,
  column: { select: { name: true, color: true, category: true, boardId: true } }
} as const

type SummaryRow = {
  id: number
  title: string
  archived: boolean
  columnId: number
  priority: string | null
  column: { name: string, color: string, category: string, boardId: number }
}

/** A blocker stops blocking once it's in a "done" column or archived. */
export function isOpenBlocker(blocker: { archived: boolean, column: { category: string } }) {
  return !blocker.archived && blocker.column.category !== 'done'
}

function toSummary({ column, ...card }: SummaryRow) {
  return {
    ...card,
    boardId: column.boardId,
    columnName: column.name,
    columnColor: column.color,
    category: column.category,
    open: isOpenBlocker({ archived: card.archived, column })
  }
}

export async function listDependencies(cardId: number) {
  const [blockedBy, blocking] = await Promise.all([
    db.cardDependency.findMany({ where: { cardId }, include: { blocker: { select: cardSummary } }, orderBy: { createdAt: 'asc' } }),
    db.cardDependency.findMany({ where: { blockerId: cardId }, include: { card: { select: cardSummary } }, orderBy: { createdAt: 'asc' } })
  ])
  const blockers = blockedBy.map(d => toSummary(d.blocker))
  return {
    blocked: blockers.some(b => b.open),
    blockedBy: blockers,
    blocking: blocking.map(d => toSummary(d.card))
  }
}

/** Open blocker ids of each given card (cards without any are left out). */
export async function openBlockersByCard(cardIds: number[]) {
  if (!cardIds.length) return new Map<number, number[]>()
  const rows = await db.cardDependency.findMany({
    where: { cardId: { in: cardIds } },
    select: { cardId: true, blockerId: true, blocker: { select: { archived: true, column: { select: { category: true } } } } }
  })
  const result = new Map<number, number[]>()
  for (const row of rows) {
    if (!isOpenBlocker(row.blocker)) continue
    result.set(row.cardId, [...(result.get(row.cardId) ?? []), row.blockerId])
  }
  return result
}

/** True when `from` can reach `to` following "blocked by" edges, i.e. adding to → from would close a cycle. */
async function reaches(from: number, to: number) {
  const seen = new Set<number>([from])
  let frontier = [from]
  while (frontier.length) {
    const edges = await db.cardDependency.findMany({ where: { cardId: { in: frontier } }, select: { blockerId: true } })
    frontier = []
    for (const { blockerId } of edges) {
      if (blockerId === to) return true
      if (!seen.has(blockerId)) {
        seen.add(blockerId)
        frontier.push(blockerId)
      }
    }
  }
  return false
}

export async function addDependency(cardId: number, blockerId: number) {
  if (cardId === blockerId) throw new DependencyError('Um card não pode bloquear a si mesmo')
  const [card, blocker] = await Promise.all([
    db.card.findUnique({ where: { id: cardId }, select: { id: true, title: true } }),
    db.card.findUnique({ where: { id: blockerId }, select: { id: true, title: true } })
  ])
  if (!card) throw new DependencyError(`Card ${cardId} não encontrado`)
  if (!blocker) throw new DependencyError(`Card ${blockerId} não encontrado`)

  const existing = await db.cardDependency.findUnique({ where: { cardId_blockerId: { cardId, blockerId } } })
  if (existing) return listDependencies(cardId)
  if (await reaches(blockerId, cardId)) {
    throw new DependencyError(`#${blockerId} já depende de #${cardId} (direta ou indiretamente); isso criaria um ciclo`)
  }

  await db.$transaction(async (tx) => {
    await tx.cardDependency.create({ data: { cardId, blockerId } })
    await logActivity(cardId, 'dependency_added', { blockerId, title: blocker.title }, tx)
  })
  return listDependencies(cardId)
}

export async function removeDependency(cardId: number, blockerId: number) {
  const existing = await db.cardDependency.findUnique({
    where: { cardId_blockerId: { cardId, blockerId } },
    include: { blocker: { select: { title: true } } }
  })
  if (existing) {
    await db.$transaction(async (tx) => {
      await tx.cardDependency.delete({ where: { cardId_blockerId: { cardId, blockerId } } })
      await logActivity(cardId, 'dependency_removed', { blockerId, title: existing.blocker.title }, tx)
    })
  }
  return listDependencies(cardId)
}

/**
 * Warnings for moves that take a card with open blockers to a later stage (todo → doing → done). Moves are never
 * prevented; the UI confirms first and the MCP gets these back in its response.
 */
export async function blockedMoveWarnings(moves: { cardId: number, fromColumnId: number, toColumnId: number }[]) {
  const relevant = moves.filter(m => m.fromColumnId !== m.toColumnId)
  if (!relevant.length) return []

  const columnIds = [...new Set(relevant.flatMap(m => [m.fromColumnId, m.toColumnId]))]
  const columns = await db.boardColumn.findMany({ where: { id: { in: columnIds } }, select: { id: true, name: true, category: true } })
  const byId = new Map(columns.map(c => [c.id, c]))
  const forward = relevant.filter(m => categoryRank(byId.get(m.toColumnId)?.category ?? 'todo') > categoryRank(byId.get(m.fromColumnId)?.category ?? 'todo'))
  if (!forward.length) return []

  const blockers = await openBlockersByCard(forward.map(m => m.cardId))
  return forward
    .filter(m => blockers.has(m.cardId))
    .map(m => ({
      cardId: m.cardId,
      blockedBy: blockers.get(m.cardId)!,
      message: `Card #${m.cardId} foi movido para "${byId.get(m.toColumnId)?.name}" mas ainda está bloqueado por ${blockers.get(m.cardId)!.map(id => `#${id}`).join(', ')}`
    }))
}
