import type {
  ActivityLogEntry,
  AdoWorkItem,
  Attachment,
  Board,
  BoardColumn,
  Card,
  CardDependency,
  CardTag,
  Comment,
  Subtask,
  Tag,
  TimeEntry
} from '@prisma/client'

export const TRASH_RETENTION_DAYS = 30

export type TrashKind = 'board' | 'column' | 'card'

/** Dates survive the JSON round trip as ISO strings, which Prisma accepts back on insert. */
type Stored<T> = { [K in keyof T]: T[K] extends Date ? string | Date : T[K] extends Date | null ? string | Date | null : T[K] }

/** Every row a delete removed. Board and tags are only present when a whole board was deleted. */
export interface TrashSnapshot {
  version: 1
  board: (Stored<Board> & { adoLinked: boolean }) | null
  tags: Stored<Tag>[]
  columns: Stored<BoardColumn>[]
  cards: Stored<Card>[]
  subtasks: Stored<Subtask>[]
  cardTags: CardTag[]
  timeEntries: Stored<TimeEntry>[]
  activity: Stored<ActivityLogEntry>[]
  comments: Stored<Comment>[]
  attachments: Stored<Attachment>[]
  adoWorkItems: Stored<AdoWorkItem>[]
  /** "Blocked by" links touching the deleted cards (absent in items trashed before dependencies existed). */
  dependencies?: Stored<CardDependency>[]
}

/** Raised when an item can't be restored as things stand (e.g. its board was deleted too) — endpoints turn it into a 409. */
export class TrashRestoreError extends Error {}

export interface RestoreContext {
  existingBoardIds: Set<number>
  existingColumnIds: Set<number>
  existingCardIds: Set<number>
  existingTagIds: Set<number>
  existingAdoIds: Set<number>
  /** Where cards go when their column no longer exists (the first column of the origin board), if any. */
  fallbackColumnId: number | null
}

export function expiresAt(deletedAt: Date, days = TRASH_RETENTION_DAYS) {
  return new Date(deletedAt.getTime() + days * 24 * 60 * 60 * 1000)
}

export function isExpired(deletedAt: Date, now: Date, days = TRASH_RETENTION_DAYS) {
  return expiresAt(deletedAt, days).getTime() <= now.getTime()
}

/** Parents before children, so every insert can reference a parent that is already there. */
export function orderParentsFirst<T extends { id: number, parentId: number | null }>(cards: T[]) {
  const ids = new Set(cards.map(c => c.id))
  const emitted = new Set<number>()
  const ordered: T[] = []
  let pending = cards

  while (pending.length) {
    const ready = pending.filter(c => c.parentId === null || !ids.has(c.parentId) || emitted.has(c.parentId))
    // A cycle can't come from the database, but never loop forever on a malformed payload.
    const batch = ready.length ? ready : pending
    for (const card of batch) {
      ordered.push(card)
      emitted.add(card.id)
    }
    pending = pending.filter(c => !emitted.has(c.id))
  }
  return ordered
}

/**
 * Pure decision step of a restore: checks the snapshot still fits the live data and returns exactly the rows to insert.
 * Cards whose parent is gone become top-level; cards whose column is gone go to `fallbackColumnId`; tag links and Azure
 * DevOps links that would clash with what exists now are dropped instead of failing the whole restore.
 */
export function buildRestorePlan(snapshot: TrashSnapshot, ctx: RestoreContext) {
  if (snapshot.board && ctx.existingBoardIds.has(snapshot.board.id)) {
    throw new TrashRestoreError('Já existe um board com o mesmo id')
  }

  const columnIds = new Set(snapshot.columns.map(c => c.id))
  for (const column of snapshot.columns) {
    if (ctx.existingColumnIds.has(column.id)) throw new TrashRestoreError('Já existe uma coluna com o mesmo id')
    if (!snapshot.board && !ctx.existingBoardIds.has(column.boardId)) {
      throw new TrashRestoreError('O board desta coluna também foi excluído. Restaure o board primeiro')
    }
  }

  const cardIds = new Set(snapshot.cards.map(c => c.id))
  const cards = orderParentsFirst(snapshot.cards.map((card) => {
    if (ctx.existingCardIds.has(card.id)) throw new TrashRestoreError('Já existe um card com o mesmo id')

    let columnId = card.columnId
    if (!columnIds.has(columnId) && !ctx.existingColumnIds.has(columnId)) {
      if (ctx.fallbackColumnId === null) {
        throw new TrashRestoreError('A coluna e o board deste card também foram excluídos. Restaure o board primeiro')
      }
      columnId = ctx.fallbackColumnId
    }

    const parentId = card.parentId !== null && (cardIds.has(card.parentId) || ctx.existingCardIds.has(card.parentId))
      ? card.parentId
      : null

    return { ...card, columnId, parentId }
  }))

  const tagIds = new Set([...snapshot.tags.map(t => t.id), ...ctx.existingTagIds])
  const adoIdsInUse = new Set(ctx.existingAdoIds)
  const adoWorkItems = snapshot.adoWorkItems.filter((item) => {
    if (adoIdsInUse.has(item.adoId)) return false
    adoIdsInUse.add(item.adoId)
    return true
  })

  // A link comes back only if the card on its other end exists (restored now or still live).
  const liveOrRestored = (id: number) => cardIds.has(id) || ctx.existingCardIds.has(id)
  const dependencies = (snapshot.dependencies ?? []).filter(d => liveOrRestored(d.cardId) && liveOrRestored(d.blockerId))

  return {
    board: snapshot.board,
    tags: snapshot.tags,
    columns: snapshot.columns,
    cards,
    subtasks: snapshot.subtasks,
    cardTags: snapshot.cardTags.filter(link => tagIds.has(link.tagId)),
    timeEntries: snapshot.timeEntries,
    activity: snapshot.activity,
    comments: snapshot.comments,
    attachments: snapshot.attachments,
    adoWorkItems,
    dependencies
  }
}

export type RestorePlan = ReturnType<typeof buildRestorePlan>
