import { db } from '../utils/db'
import { aggregateByActor, buildFlowReport, weekStart, type FlowCard, type FlowEvent } from '../utils/metrics'
import { entryDurationMs } from '../utils/timeReport'
import { isOpenBlocker } from './dependencies'

const FLOW_EVENTS = ['moved_column', 'card_archived', 'card_unarchived']

function parsePayload(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch {
    return {}
  }
}

function toFlowEvent(row: { eventType: string, payload: string | null, createdAt: Date }): FlowEvent | null {
  if (row.eventType === 'card_archived') return { at: row.createdAt, type: 'archived' }
  if (row.eventType === 'card_unarchived') return { at: row.createdAt, type: 'unarchived' }
  const { fromColumnId, toColumnId } = parsePayload(row.payload)
  if (typeof fromColumnId !== 'number' || typeof toColumnId !== 'number') return null
  return { at: row.createdAt, type: 'moved', fromColumnId, toColumnId }
}

/** Lead/cycle time, weekly throughput and CFD. Cards are picked by the board they are on now. */
export async function getFlowReport(range: { from: Date, to: Date }, boardId?: number) {
  const where = boardId === undefined ? {} : { column: { boardId } }
  const [columns, cards] = await Promise.all([
    db.boardColumn.findMany({ select: { id: true, boardId: true, name: true, color: true, category: true, position: true } }),
    db.card.findMany({
      where: { ...where, createdAt: { lt: range.to } },
      select: {
        id: true,
        title: true,
        createdAt: true,
        columnId: true,
        archived: true,
        column: { select: { boardId: true } },
        activity: { where: { eventType: { in: FLOW_EVENTS } }, orderBy: { createdAt: 'asc' }, select: { eventType: true, payload: true, createdAt: true } }
      }
    })
  ])

  const flowCards: FlowCard[] = cards.map(card => ({
    id: card.id,
    title: card.title,
    boardId: card.column.boardId,
    createdAt: card.createdAt,
    columnId: card.columnId,
    archived: card.archived,
    events: card.activity.map(toFlowEvent).filter(e => e !== null)
  }))

  const boardColumns = boardId === undefined ? undefined : columns.filter(c => c.boardId === boardId)
  return buildFlowReport(flowCards, columns, range, { boardColumns })
}

/** What the user and each agent did in the period: cards created, moved and completed, comments and tracked time. */
export async function getActorReport(range: { from: Date, to: Date }, boardId?: number) {
  const card = boardId === undefined ? {} : { card: { column: { boardId } } }
  const [columns, activity, entries] = await Promise.all([
    db.boardColumn.findMany({ select: { id: true, category: true } }),
    db.activityLogEntry.findMany({
      where: { ...card, createdAt: { gte: range.from, lt: range.to }, eventType: { in: ['card_created', 'moved_column', 'comment_added'] } },
      select: { actor: true, eventType: true, cardId: true, payload: true }
    }),
    db.timeEntry.findMany({
      where: { ...card, startedAt: { gte: range.from, lt: range.to } },
      select: { actor: true, startedAt: true, durationMs: true }
    })
  ])

  const categories = new Map(columns.map(c => [c.id, c.category]))
  const now = new Date()
  const rows = aggregateByActor(
    activity.map(({ payload, ...row }) => {
      const { toColumnId } = parsePayload(payload)
      return { ...row, toColumnId: typeof toColumnId === 'number' ? toColumnId : undefined }
    }),
    entries.map(e => ({ actor: e.actor, durationMs: entryDurationMs(e, now) })),
    id => categories.get(id)
  )
  return { from: range.from.toISOString(), to: range.to.toISOString(), actors: rows }
}

/** Home page numbers, per board: open, overdue and blocked cards, time tracked this week and the running timer. */
export async function getDashboard(since: Date = weekStart(new Date())) {
  const now = new Date()
  const [boards, cards, entries, running] = await Promise.all([
    db.board.findMany({ orderBy: { position: 'asc' }, select: { id: true } }),
    db.card.findMany({
      where: { archived: false, column: { category: { not: 'done' } } },
      select: {
        dueDate: true,
        column: { select: { boardId: true } },
        blockedBy: { select: { blocker: { select: { archived: true, column: { select: { category: true } } } } } }
      }
    }),
    db.timeEntry.findMany({
      where: { OR: [{ startedAt: { gte: since } }, { endedAt: null }] },
      select: { startedAt: true, durationMs: true, card: { select: { column: { select: { boardId: true } } } } }
    }),
    db.timeEntry.findMany({
      where: { endedAt: null },
      orderBy: { startedAt: 'desc' },
      select: { id: true, startedAt: true, card: { select: { id: true, title: true, column: { select: { boardId: true } } } } }
    })
  ])

  const stats = new Map(boards.map(b => [b.id, {
    boardId: b.id,
    open: 0,
    overdue: 0,
    blocked: 0,
    weekMs: 0,
    runningTimer: null as null | { entryId: number, cardId: number, cardTitle: string, startedAt: string }
  }]))

  for (const card of cards) {
    const row = stats.get(card.column.boardId)
    if (!row) continue
    row.open++
    if (card.dueDate && card.dueDate < now) row.overdue++
    if (card.blockedBy.some(d => isOpenBlocker(d.blocker))) row.blocked++
  }
  for (const entry of entries) {
    const row = stats.get(entry.card.column.boardId)
    if (!row) continue
    // a running timer started before the week only counts its part inside it
    const startedAt = entry.startedAt < since ? since : entry.startedAt
    row.weekMs += entryDurationMs({ startedAt, durationMs: entry.durationMs }, now)
  }
  for (const entry of running) {
    const row = stats.get(entry.card.column.boardId)
    if (row && !row.runningTimer) {
      row.runningTimer = { entryId: entry.id, cardId: entry.card.id, cardTitle: entry.card.title, startedAt: entry.startedAt.toISOString() }
    }
  }

  return { since: since.toISOString(), boards: [...stats.values()] }
}
