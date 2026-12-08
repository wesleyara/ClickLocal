import type { Prisma } from '@prisma/client'
import { boardRepository } from '../repositories/boardRepository'
import { nextPosition } from '../utils/position'
import { resolveTemplate, templateToBoardCreateData } from './boardTemplates'
import { trashBoard } from './trash'
import { openBlockersByCard } from './dependencies'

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

export async function getBoardFull(id: number) {
  const board = await boardRepository.findByIdWithColumnsAndCards(id)
  if (!board) return null

  const { columns, ...rest } = board
  const blockers = await openBlockersByCard(columns.flatMap(c => c.cards.map(card => card.id)))
  const columnById = new Map(columns.map(c => [c.id, c]))
  return {
    board: rest,
    columns: columns.map(({ adoStateCategory, ...column }) => ({
      ...column,
      adoStateCategory,
      cards: column.cards.map(({ subtasks, tags, timeEntries, children, ado, ...card }) => ({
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
        ado
      }))
    }))
  }
}
