import type { Prisma } from '@prisma/client'
import { boardRepository } from '../repositories/boardRepository'
import { nextPosition } from '../utils/position'
import { resolveTemplate, templateToBoardCreateData } from './boardTemplates'
import { trashBoard } from './trash'
import { openBlockersByCard } from './dependencies'
import { runningTimersBelow } from './runningTimers'

export async function listBoards() {
  const boards = await boardRepository.findMany()

  return boards.map(({ _count, columns, ...board }) => ({
    ...board,
    columnCount: _count.columns,
    cardCount: columns.reduce((sum, c) => sum + c._count.cards, 0)
  }))
}

export function getBoard(id: number) {
  return boardRepository.findById(id)
}

export class TemplateNotFoundError extends Error {
  constructor(templateId: string) {
    super(`Board template not found: ${templateId}`)
  }
}

export async function createBoard(input: { name: string, description?: string | null, templateId?: string | null }) {
  const template = input.templateId ? await resolveTemplate(input.templateId) : null
  if (input.templateId && !template) throw new TemplateNotFoundError(input.templateId)

  const last = await boardRepository.findLastByPosition()

  // Nested writes: Prisma creates the board, its columns and tags atomically.
  return boardRepository.create({
    name: input.name.trim(),
    description: input.description?.trim() || null,
    position: nextPosition(last?.position),
    ...(template ? templateToBoardCreateData(template) : {})
  })
}

export function updateBoard(id: number, input: { name?: string, description?: string | null }) {
  const data: Prisma.BoardUpdateInput = {}
  if (input.name !== undefined) data.name = input.name.trim()
  if (input.description !== undefined) data.description = input.description?.trim() || null

  return boardRepository.update(id, data)
}

/** Moves the board (with its columns, cards and everything under them) to the trash, where it can be restored for 30 days. */
export async function deleteBoard(id: number) {
  const item = await trashBoard(id)
  return { trashItemId: item.id }
}

export function listArchivedCards(boardId: number) {
  return boardRepository.findArchivedCards(boardId)
}

type ColumnRef = { id: number, name: string, color: string, position: number }
type CardWithBoardIncludes = NonNullable<Awaited<ReturnType<typeof boardRepository.findByIdWithColumnsAndCards>>>['columns'][number]['cards'][number]

/** The card as the board renders it: counts instead of lists, open blockers, running timer. */
function toBoardCard(
  { subtasks, tags, timeEntries, children, ado, ...card }: CardWithBoardIncludes,
  columnById: Map<number, ColumnRef>,
  blockers: Map<number, number[]>,
  timersBelow: Map<number, Date>
) {
  return {
    ...card,
    subtaskCount: subtasks.length,
    subtaskDoneCount: subtasks.filter(s => s.completed).length,
    childCount: children.length,
    childrenByColumn: [...children.reduce((acc, ch) => acc.set(ch.columnId, (acc.get(ch.columnId) ?? 0) + 1), new Map<number, number>())]
      .map(([columnId, count]) => ({ columnId, count, name: columnById.get(columnId)?.name ?? '', color: columnById.get(columnId)?.color ?? null }))
      .sort((a, b) => (columnById.get(a.columnId)?.position ?? 0) - (columnById.get(b.columnId)?.position ?? 0)),
    tags: tags.map(t => t.tag),
    blockedBy: blockers.get(card.id) ?? [],
    hasRunningTimer: timeEntries.length > 0,
    runningTimerStartedAt: timeEntries[0]?.startedAt ?? null,
    /** A timer running on a subtask (any depth): the card shows it too. */
    childRunningTimerStartedAt: timersBelow.get(card.id) ?? null,
    ado
  }
}

export async function getBoardFull(id: number) {
  const board = await boardRepository.findByIdWithColumnsAndCards(id)
  if (!board) return null

  const { columns, ...rest } = board
  const [blockers, timersBelow] = await Promise.all([
    openBlockersByCard(columns.flatMap(c => c.cards.map(card => card.id))),
    runningTimersBelow()
  ])
  const columnById = new Map(columns.map(c => [c.id, c]))
  return {
    board: rest,
    columns: columns.map(({ adoStateCategory, ...column }) => ({
      ...column,
      adoStateCategory,
      cards: column.cards.map(card => toBoardCard(card, columnById, blockers, timersBelow))
    }))
  }
}

/**
 * Board summaries of the top-level cards touched by a change to `ids`, so the client can patch a
 * few cards instead of refetching the whole board. A child card resolves to its top-level ancestor
 * (its counts changed); `removed` lists ids that are no longer top-level, active cards on this board.
 */
export async function getBoardCardSummaries(boardId: number, ids: number[]) {
  const removed = new Set<number>()
  const roots = new Set<number>()

  for (const id of ids) {
    let current = await boardRepository.findCardLineage(id)
    if (!current) {
      removed.add(id)
      continue
    }
    if (current.parentId !== null) removed.add(id)
    for (let depth = 0; current?.parentId !== null && current && depth < 10; depth++) {
      current = await boardRepository.findCardLineage(current.parentId)
    }
    if (current) roots.add(current.id)
  }

  const [cards, columns] = await Promise.all([
    boardRepository.findBoardCardsByIds(boardId, [...roots]),
    boardRepository.findColumnRefs(boardId)
  ])
  for (const id of roots) if (!cards.some(c => c.id === id)) removed.add(id)

  const [blockers, timersBelow] = await Promise.all([openBlockersByCard(cards.map(c => c.id)), runningTimersBelow()])
  const columnById = new Map(columns.map(c => [c.id, c]))
  return {
    cards: cards.map(card => toBoardCard(card, columnById, blockers, timersBelow)),
    removed: [...removed]
  }
}
