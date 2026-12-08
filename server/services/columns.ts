import type { Prisma } from '@prisma/client'
import { columnRepository } from '../repositories/columnRepository'
import { nextPosition } from '../utils/position'
import { trashColumn } from './trash'

export async function createColumn(boardId: number, input: { name: string }) {
  const last = await columnRepository.findLastByPosition(boardId)

  return columnRepository.create({
    name: input.name.trim(),
    position: nextPosition(last?.position),
    board: { connect: { id: boardId } }
  })
}

export function updateColumn(id: number, input: { name?: string, color?: string, adoStateCategory?: string | null }) {
  const data: Prisma.BoardColumnUpdateInput = {}
  if (input.name !== undefined) data.name = input.name.trim()
  if (input.color !== undefined) data.color = input.color
  if (input.adoStateCategory !== undefined) data.adoStateCategory = input.adoStateCategory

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
