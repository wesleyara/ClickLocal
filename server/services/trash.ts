import type { Prisma } from '@prisma/client'
import { db, type DbClient } from '../utils/db'
import { nextPosition } from '../utils/position'
import { deleteImage } from '../utils/storage'
import {
  TRASH_RETENTION_DAYS,
  TrashRestoreError,
  buildRestorePlan,
  expiresAt,
  type TrashKind,
  type TrashSnapshot
} from '../utils/trash'

export class TrashItemNotFoundError extends Error {}

function restoredPosition(original: number, siblings: { position: number }[]) {
  if (!siblings.some(s => s.position === original)) return original
  return nextPosition(Math.max(...siblings.map(s => s.position)))
}

/** Ids of the given cards plus every descendant, since deleting a card cascades to its children wherever they are. */
async function collectCardTree(client: DbClient, rootIds: number[]) {
  const all = new Set(rootIds)
  let frontier = rootIds
  while (frontier.length) {
    const children = await client.card.findMany({ where: { parentId: { in: frontier } }, select: { id: true } })
    frontier = children.map(c => c.id).filter(id => !all.has(id))
    for (const id of frontier) all.add(id)
  }
  return [...all]
}

async function snapshotCards(client: DbClient, cardIds: number[]) {
  const where = { cardId: { in: cardIds } }
  const [cards, subtasks, cardTags, timeEntries, activity, comments, attachments, adoWorkItems, dependencies] = await Promise.all([
    client.card.findMany({ where: { id: { in: cardIds } } }),
    client.subtask.findMany({ where }),
    client.cardTag.findMany({ where }),
    client.timeEntry.findMany({ where }),
    client.activityLogEntry.findMany({ where }),
    client.comment.findMany({ where }),
    client.attachment.findMany({ where }),
    client.adoWorkItem.findMany({ where }),
    client.cardDependency.findMany({ where: { OR: [{ cardId: { in: cardIds } }, { blockerId: { in: cardIds } }] } })
  ])
  return { cards, subtasks, cardTags, timeEntries, activity, comments, attachments, adoWorkItems, dependencies }
}

async function moveToTrash(
  client: Prisma.TransactionClient,
  item: { kind: TrashKind, entityId: number, title: string, boardId: number, boardName: string },
  snapshot: TrashSnapshot
) {
  return client.trashItem.create({
    data: {
      ...item,
      cardCount: snapshot.cards.length,
      payload: JSON.stringify(snapshot)
    }
  })
}

/** Snapshots the board with everything under it, stores it in the trash and deletes it — atomically. */
export function trashBoard(id: number) {
  return db.$transaction(async (tx) => {
    const board = await tx.board.findUniqueOrThrow({ where: { id }, include: { adoConnection: { select: { id: true } } } })
    const [tags, columns] = await Promise.all([
      tx.tag.findMany({ where: { boardId: id } }),
      tx.boardColumn.findMany({ where: { boardId: id } })
    ])
    const rootIds = (await tx.card.findMany({ where: { column: { boardId: id } }, select: { id: true } })).map(c => c.id)
    const rows = await snapshotCards(tx, await collectCardTree(tx, rootIds))

    const { adoConnection, ...boardRow } = board
    const snapshot: TrashSnapshot = { version: 1, board: { ...boardRow, adoLinked: !!adoConnection }, tags, columns, ...rows }

    const item = await moveToTrash(tx, { kind: 'board', entityId: id, title: board.name, boardId: id, boardName: board.name }, snapshot)
    await tx.board.delete({ where: { id } })
    return item
  })
}

export function trashColumn(id: number) {
  return db.$transaction(async (tx) => {
    const column = await tx.boardColumn.findUniqueOrThrow({ where: { id }, include: { board: { select: { name: true } } } })
    const rootIds = (await tx.card.findMany({ where: { columnId: id }, select: { id: true } })).map(c => c.id)
    const rows = await snapshotCards(tx, await collectCardTree(tx, rootIds))

    const { board, ...columnRow } = column
    const snapshot: TrashSnapshot = { version: 1, board: null, tags: [], columns: [columnRow], ...rows }

    const item = await moveToTrash(tx, { kind: 'column', entityId: id, title: column.name, boardId: column.boardId, boardName: board.name }, snapshot)
    await tx.boardColumn.delete({ where: { id } })
    return item
  })
}

export function trashCard(id: number) {
  return db.$transaction(async (tx) => {
    const card = await tx.card.findUniqueOrThrow({
      where: { id },
      include: { column: { select: { boardId: true, board: { select: { name: true } } } } }
    })
    const rows = await snapshotCards(tx, await collectCardTree(tx, [id]))
    const snapshot: TrashSnapshot = { version: 1, board: null, tags: [], columns: [], ...rows }

    const item = await moveToTrash(tx, { kind: 'card', entityId: id, title: card.title, boardId: card.column.boardId, boardName: card.column.board.name }, snapshot)
    await tx.card.delete({ where: { id } })
    return item
  })
}

export async function listTrash() {
  const items = await db.trashItem.findMany({
    orderBy: { deletedAt: 'desc' },
    select: { id: true, kind: true, entityId: true, title: true, boardId: true, boardName: true, cardCount: true, deletedAt: true }
  })
  return items.map(item => ({ ...item, expiresAt: expiresAt(item.deletedAt) }))
}

async function existingIds(tx: Prisma.TransactionClient, snapshot: TrashSnapshot) {
  const boardIds = [...new Set([snapshot.board?.id, ...snapshot.columns.map(c => c.boardId)].filter((id): id is number => id !== undefined))]
  const columnIds = [...new Set([...snapshot.columns.map(c => c.id), ...snapshot.cards.map(c => c.columnId)])]
  const cardIds = [...new Set([
    ...snapshot.cards.map(c => c.id),
    ...snapshot.cards.map(c => c.parentId).filter((id): id is number => id !== null),
    ...(snapshot.dependencies ?? []).flatMap(d => [d.cardId, d.blockerId])
  ])]
  const tagIds = [...new Set(snapshot.cardTags.map(l => l.tagId))]
  const adoIds = snapshot.adoWorkItems.map(w => w.adoId)

  const [boards, columns, cards, tags, ado] = await Promise.all([
    tx.board.findMany({ where: { id: { in: boardIds } }, select: { id: true } }),
    tx.boardColumn.findMany({ where: { id: { in: columnIds } }, select: { id: true } }),
    tx.card.findMany({ where: { id: { in: cardIds } }, select: { id: true } }),
    tx.tag.findMany({ where: { id: { in: tagIds } }, select: { id: true } }),
    tx.adoWorkItem.findMany({ where: { adoId: { in: adoIds } }, select: { adoId: true } })
  ])
  return {
    existingBoardIds: new Set(boards.map(b => b.id)),
    existingColumnIds: new Set(columns.map(c => c.id)),
    existingCardIds: new Set(cards.map(c => c.id)),
    existingTagIds: new Set(tags.map(t => t.id)),
    existingAdoIds: new Set(ado.map(a => a.adoId))
  }
}

/** Re-inserts every row of the snapshot with its original ids, so links, comments and hours come back exactly as they were. */
export function restoreTrashItem(id: number) {
  return db.$transaction(async (tx) => {
    const item = await tx.trashItem.findUnique({ where: { id } })
    if (!item) throw new TrashItemNotFoundError()
    const snapshot = JSON.parse(item.payload) as TrashSnapshot

    const ids = await existingIds(tx, snapshot)
    // A card whose column is gone goes to the first column of its board, if the board still exists.
    const fallback = !snapshot.board && item.boardId !== null
      ? await tx.boardColumn.findFirst({ where: { boardId: item.boardId }, orderBy: { position: 'asc' }, select: { id: true } })
      : null
    const plan = buildRestorePlan(snapshot, { ...ids, fallbackColumnId: fallback?.id ?? null })

    // The restored item goes back to its old place in its list, or to the end if something else took that exact spot.
    // Positions of everything inside it are kept as they were.
    if (plan.board) {
      const { adoLinked, ...board } = plan.board
      const siblings = await tx.board.findMany({ select: { position: true } })
      await tx.board.create({ data: { ...board, position: restoredPosition(board.position, siblings) } })
      if (adoLinked) {
        await tx.azureDevOpsConnection.updateMany({ where: { boardId: null }, data: { boardId: board.id } })
      }
    }
    if (plan.tags.length) await tx.tag.createMany({ data: plan.tags })

    for (const column of plan.columns) {
      const position = item.kind === 'column'
        ? restoredPosition(column.position, await tx.boardColumn.findMany({ where: { boardId: column.boardId }, select: { position: true } }))
        : column.position
      await tx.boardColumn.create({ data: { ...column, position } })
    }

    for (const card of plan.cards) {
      const isRoot = item.kind === 'card' && card.id === item.entityId
      const position = isRoot
        ? restoredPosition(card.position, await tx.card.findMany({ where: { columnId: card.columnId }, select: { position: true } }))
        : card.position
      await tx.card.create({ data: { ...card, position } })
    }

    if (plan.subtasks.length) await tx.subtask.createMany({ data: plan.subtasks })
    if (plan.cardTags.length) await tx.cardTag.createMany({ data: plan.cardTags })
    if (plan.timeEntries.length) await tx.timeEntry.createMany({ data: plan.timeEntries })
    if (plan.activity.length) await tx.activityLogEntry.createMany({ data: plan.activity })
    if (plan.comments.length) await tx.comment.createMany({ data: plan.comments })
    if (plan.attachments.length) await tx.attachment.createMany({ data: plan.attachments })
    if (plan.adoWorkItems.length) await tx.adoWorkItem.createMany({ data: plan.adoWorkItems })
    if (plan.dependencies.length) await tx.cardDependency.createMany({ data: plan.dependencies })

    await tx.trashItem.delete({ where: { id } })

    const boardId = plan.board?.id ?? plan.columns[0]?.boardId ?? item.boardId
    return { kind: item.kind as TrashKind, entityId: item.entityId, boardId }
  })
}

/** Files of the given trash items that no live attachment points to any more. */
async function unreferencedFiles(payloads: string[]) {
  const keys = payloads.flatMap(p => (JSON.parse(p) as TrashSnapshot).attachments.map(a => a.storageKey))
  if (!keys.length) return []
  const live = await db.attachment.findMany({ where: { storageKey: { in: keys } }, select: { storageKey: true } })
  const inUse = new Set(live.map(a => a.storageKey))
  return keys.filter(key => !inUse.has(key))
}

async function destroy(where: Prisma.TrashItemWhereInput) {
  const items = await db.trashItem.findMany({ where, select: { id: true, payload: true } })
  if (!items.length) return { deleted: 0 }
  const files = await unreferencedFiles(items.map(i => i.payload))
  await db.trashItem.deleteMany({ where: { id: { in: items.map(i => i.id) } } })
  await Promise.all(files.map(key => deleteImage(key).catch(() => {})))
  return { deleted: items.length }
}

/** Deletes one trash item for good, along with its attachment files. */
export async function deleteTrashItem(id: number) {
  const result = await destroy({ id })
  if (!result.deleted) throw new TrashItemNotFoundError()
  return result
}

export function emptyTrash() {
  return destroy({})
}

/** Deletes for good whatever has been in the trash longer than the retention period. */
export function purgeExpiredTrash(now = new Date()) {
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000)
  return destroy({ deletedAt: { lte: cutoff } })
}

export { TrashRestoreError }
