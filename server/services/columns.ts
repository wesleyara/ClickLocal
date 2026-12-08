import type { Prisma } from '@prisma/client'
import { columnRepository } from '../repositories/columnRepository'
import { nextPosition } from '../utils/position'
import { inferColumnCategory, type ColumnCategory } from '../../shared/utils/workflow'
import { trashColumn } from './trash'

export async function createColumn(boardId: number, input: { name: string }) {
  const last = await columnRepository.findLastByPosition(boardId)

  return columnRepository.create({
    name: input.name.trim(),
    category: inferColumnCategory(input.name),
    position: nextPosition(last?.position),
    board: { connect: { id: boardId } }
  })
}

export interface ColumnPatch {
  name?: string
  color?: string
  adoStateCategory?: string | null
  category?: ColumnCategory
  wipLimit?: number | null
}

export function updateColumn(id: number, input: ColumnPatch) {
  const data: Prisma.BoardColumnUpdateInput = {}
  if (input.name !== undefined) data.name = input.name.trim()
  if (input.color !== undefined) data.color = input.color
  if (input.adoStateCategory !== undefined) data.adoStateCategory = input.adoStateCategory
  if (input.category !== undefined) data.category = input.category
  if (input.wipLimit !== undefined) data.wipLimit = input.wipLimit

  return columnRepository.update(id, data)
}

/** Moves the column and its cards to the trash, where it can be restored for 30 days. */
export async function deleteColumn(id: number) {
  const item = await trashColumn(id)
  return { trashItemId: item.id }
}

export function reorderColumns(updates: { id: number, position: number }[]) {
  return columnRepository.updatePositions(updates)
}
