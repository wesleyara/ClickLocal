import type { Prisma } from '@prisma/client'
import { azureDevOpsRepository } from '../repositories/azureDevOpsRepository'
import { cardRepository } from '../repositories/cardRepository'
import { columnRepository } from '../repositories/columnRepository'
import type { CardPriority } from '../../shared/utils/workflow'
import { timeEntryRepository } from '../repositories/timeEntryRepository'
import { descendantIds } from '../utils/cardTree'
import { pushStateForMoves } from './azureDevOps/state'
import { trashCard } from './trash'
import { runningTimersBelow } from './runningTimers'
import { blockedMoveWarnings, listDependencies } from './dependencies'
import { logActivity } from '../utils/activity'
import { db } from '../utils/db'
import { nextPosition } from '../utils/position'

export async function getCard(id: number) {
  const card = await cardRepository.findByIdWithRelations(id)
  if (!card) return null

  const { tags, children, ado, ...rest } = card
  const adoWithType = ado
    ? { ...ado, supportsCompletedWork: (await azureDevOpsRepository.findType(ado.project, ado.type))?.supportsCompletedWork ?? true }
    : null

  const subtaskIds = descendantIds(await cardRepository.findHierarchy(), id)
  const subtaskEntries = subtaskIds.length ? await timeEntryRepository.findByCardIds(subtaskIds) : []

  const column = await columnRepository.findById(rest.columnId)
  const timersBelow = children.length ? await runningTimersBelow() : new Map<number, Date>()

  return {
    ...rest,
    boardId: column?.boardId ?? null,
    dependencies: await listDependencies(id),
    // time tracked on subtasks (any depth) counts towards this card
    subtaskTime: {
      durationMs: subtaskEntries.reduce((sum, e) => sum + (e.durationMs ?? 0), 0),
      runningSince: subtaskEntries.find(e => e.endedAt === null)?.startedAt ?? null
    },
    ado: adoWithType,
    tags: tags.map(t => t.tag),
    children: children.map(({ tags: childTags, subtasks, timeEntries, _count, column, ...child }) => ({
      ...child,
      runningTimerStartedAt: timeEntries[0]?.startedAt ?? null,
      childRunningTimerStartedAt: timersBelow.get(child.id) ?? null,
      columnName: column.name,
      columnColor: column.color,
      tags: childTags.map(t => t.tag),
      subtaskCount: subtasks.length,
      subtaskDoneCount: subtasks.filter(s => s.completed).length,
      childCount: _count.children
    }))
  }
}

/** Optional fields a card can be created with, besides its title. */
export interface NewCardFields {
  description?: string | null
  dueDate?: string | null
  priority?: CardPriority | null
  tagIds?: number[]
}

export class CardInputError extends Error {}

/** Tags must belong to the board the card lives on. */
async function assertTagsOnBoard(columnId: number, tagIds: number[] | undefined) {
  if (!tagIds?.length) return
  const column = await columnRepository.findById(columnId)
  if (!column) throw new CardInputError('Column not found')
  const tags = await db.tag.findMany({ where: { id: { in: tagIds }, boardId: column.boardId }, select: { id: true } })
  const found = new Set(tags.map(t => t.id))
  const missing = tagIds.filter(id => !found.has(id))
  if (missing.length) throw new CardInputError(`Tags not found on this board: ${missing.join(', ')}`)
}

function newCardData(input: NewCardFields) {
  return {
    description: input.description?.trim() || null,
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
    priority: input.priority ?? null,
    ...(input.tagIds?.length ? { tags: { create: [...new Set(input.tagIds)].map(tagId => ({ tag: { connect: { id: tagId } } })) } } : {})
  }
}

export async function createCard(columnId: number, input: { title: string } & NewCardFields) {
  await assertTagsOnBoard(columnId, input.tagIds)
  const last = await cardRepository.findLastByPosition(columnId)
  const title = input.title.trim()

  return db.$transaction(async (tx) => {
    const card = await cardRepository.create({
      title,
      ...newCardData(input),
      position: nextPosition(last?.position),
      column: { connect: { id: columnId } }
    }, tx)
    await logActivity(card.id, 'card_created', { title }, tx)
    return card
  })
}

/** A child card goes to its parent's column unless `columnId` (a column of the same board) says otherwise. */
export async function createChildCard(parentId: number, input: { title: string, columnId?: number } & NewCardFields) {
  const parent = await cardRepository.findById(parentId)
  if (!parent) throw new Error('Parent card not found')

  const columnId = input.columnId ?? parent.columnId
  if (columnId !== parent.columnId) {
    const [target, current] = await Promise.all([columnRepository.findById(columnId), columnRepository.findById(parent.columnId)])
    if (!target || target.boardId !== current?.boardId) throw new CardInputError('columnId must be a column of the parent card\'s board')
  }
  await assertTagsOnBoard(columnId, input.tagIds)

  const last = await cardRepository.findLastByPosition(columnId)
  const title = input.title.trim()

  return db.$transaction(async (tx) => {
    const card = await cardRepository.create({
      title,
      ...newCardData(input),
      position: nextPosition(last?.position),
      column: { connect: { id: columnId } },
      parent: { connect: { id: parentId } }
    }, tx)
    await logActivity(card.id, 'card_created', { title }, tx)
    await logActivity(parentId, 'child_card_added', { title }, tx)
    return card
  })
}

export async function updateCard(id: number, input: {
  title?: string
  description?: string | null
  columnId?: number
  position?: number
  dueDate?: string | null
  priority?: CardPriority | null
  archived?: boolean
}) {
  const existing = await cardRepository.findById(id)
  if (!existing) throw new Error('Card not found')

  const linked = await azureDevOpsRepository.findWorkItemByCardId(id)

  const data: Prisma.CardUpdateInput = {}
  if (input.title !== undefined && !linked) data.title = input.title.trim()
  if (input.description !== undefined && !linked) data.description = input.description || null
  if (input.columnId !== undefined) data.column = { connect: { id: input.columnId } }
  if (input.position !== undefined) data.position = input.position
  if (input.dueDate !== undefined) data.dueDate = input.dueDate ? new Date(input.dueDate) : null
  if (input.archived !== undefined) data.archived = input.archived
  if (input.priority !== undefined) data.priority = input.priority

  const updated = await db.$transaction(async (tx) => {
    const updated = await cardRepository.update(id, data, tx)

    if (input.title !== undefined && updated.title !== existing.title) {
      await logActivity(id, 'title_changed', { from: existing.title, to: updated.title }, tx)
    }
    if (input.description !== undefined && updated.description !== existing.description) {
      await logActivity(id, 'description_changed', undefined, tx)
    }
    if (input.columnId !== undefined && input.columnId !== existing.columnId) {
      await logActivity(id, 'moved_column', { fromColumnId: existing.columnId, toColumnId: input.columnId }, tx)
    }
    if (input.dueDate !== undefined) {
      const from = existing.dueDate?.toISOString() ?? null
      const to = updated.dueDate?.toISOString() ?? null
      if (from !== to) await logActivity(id, 'due_date_changed', { from, to }, tx)
    }
    if (input.priority !== undefined && (input.priority ?? null) !== existing.priority) {
      await logActivity(id, 'priority_changed', { from: existing.priority, to: input.priority ?? null }, tx)
    }
    if (input.archived !== undefined && input.archived !== existing.archived) {
      await logActivity(id, input.archived ? 'card_archived' : 'card_unarchived', undefined, tx)
    }

    return updated
  })

  const warnings = input.columnId !== undefined
    ? await blockedMoveWarnings([{ cardId: id, fromColumnId: existing.columnId, toColumnId: input.columnId }])
    : []
  return warnings.length ? { ...updated, warnings: warnings.map(w => w.message) } : updated
}

export class LinkedCardError extends Error {}

export async function deleteCard(id: number) {
  const linked = await azureDevOpsRepository.findWorkItemByCardId(id)
  if (linked) {
    throw new LinkedCardError('Card vinculado ao Azure DevOps não pode ser excluído, só arquivado')
  }
  // Attachment files stay on disk until the trash item is purged, so a restore brings them back.
  const item = await trashCard(id)
  return { trashItemId: item.id }
}

export async function reorderCards(updates: { id: number, columnId: number, position: number }[]) {
  const existing = await cardRepository.findManyByIds(updates.map(u => u.id))
  const previousById = new Map(existing.map(c => [c.id, c]))

  const moves = updates
    .map(u => ({ cardId: u.id, fromColumnId: previousById.get(u.id)?.columnId, toColumnId: u.columnId }))
    .filter((m): m is { cardId: number, fromColumnId: number, toColumnId: number } => m.fromColumnId !== undefined)

  const { failures } = await pushStateForMoves(moves)
  const failedIds = new Set(failures.map(f => f.cardId))

  const applied = updates.filter(u => !failedIds.has(u.id))
  const reverted = updates.filter(u => failedIds.has(u.id))

  const warnings = await blockedMoveWarnings(applied.map(u => ({ cardId: u.id, fromColumnId: previousById.get(u.id)?.columnId ?? u.columnId, toColumnId: u.columnId })))

  await db.$transaction(async (tx) => {
    if (applied.length > 0) await cardRepository.updatePositions(applied, tx)

    for (const update of applied) {
      const previous = previousById.get(update.id)
      if (previous && previous.columnId !== update.columnId) {
        await logActivity(update.id, 'moved_column', { fromColumnId: previous.columnId, toColumnId: update.columnId }, tx)
      }
    }

    for (const update of reverted) {
      const previous = previousById.get(update.id)!
      await cardRepository.update(update.id, {
        column: { connect: { id: previous.columnId } },
        position: previous.position
      }, tx)
    }
  })

  return { failures, warnings }
}
