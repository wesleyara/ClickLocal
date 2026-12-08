import { dayKey } from './timeReport'

/** Column change or archive toggle, from the activity log. */
export type FlowEvent
  = | { at: Date, type: 'moved', fromColumnId: number, toColumnId: number }
    | { at: Date, type: 'archived' | 'unarchived' }

export interface FlowCard {
  id: number
  title: string
  boardId: number
  createdAt: Date
  columnId: number
  archived: boolean
  /** Oldest first. */
  events: FlowEvent[]
}

export interface FlowColumn {
  id: number
  boardId: number
  name: string
  color: string
  category: string
  position: number
}

/** A stretch of time a card spent in one column; `end` null means it is still there. */
export interface ColumnSegment {
  columnId: number
  start: Date
  end: Date | null
}

/** Columns a card went through, from its creation on. The first column is the `from` of the first move (or the current one). */
export function columnSegments(card: Pick<FlowCard, 'createdAt' | 'columnId' | 'events'>): ColumnSegment[] {
  const moves = card.events.filter(e => e.type === 'moved')
  let columnId = moves[0]?.fromColumnId ?? card.columnId
  let start = card.createdAt
  const segments: ColumnSegment[] = []
  for (const move of moves) {
    segments.push({ columnId, start, end: move.at })
    columnId = move.toColumnId
    start = move.at
  }
  segments.push({ columnId, start, end: null })
  return segments
}

export interface CardFlowTimes {
  /** When the card last reached a "done" column; null when it is not done now. */
  completedAt: Date | null
  /** Creation → done. */
  leadMs: number | null
  /** First entry into a "doing" column → done; null when it never went through one. */
  cycleMs: number | null
}

export function cardFlowTimes(card: Pick<FlowCard, 'createdAt' | 'columnId' | 'events'>, categoryOf: (columnId: number) => string | undefined): CardFlowTimes {
  const segments = columnSegments(card)
  const last = segments[segments.length - 1]!
  if (categoryOf(last.columnId) !== 'done') return { completedAt: null, leadMs: null, cycleMs: null }

  // the last unbroken run of done columns: moving Done → Archive-like done column keeps the first done time
  let doneIndex = segments.length - 1
  while (doneIndex > 0 && categoryOf(segments[doneIndex - 1]!.columnId) === 'done') doneIndex--
  const completedAt = segments[doneIndex]!.start

  const firstDoing = segments.slice(0, doneIndex).find(s => categoryOf(s.columnId) === 'doing')
  return {
    completedAt,
    leadMs: completedAt.getTime() - card.createdAt.getTime(),
    cycleMs: firstDoing ? completedAt.getTime() - firstDoing.start.getTime() : null
  }
}

export interface DurationStats {
  count: number
  averageMs: number | null
  medianMs: number | null
  p85Ms: number | null
}

/** Nearest-rank percentile of an ascending list. */
function percentile(sorted: number[], p: number) {
  return sorted[Math.max(Math.ceil(p * sorted.length) - 1, 0)]!
}

export function durationStats(values: number[]): DurationStats {
  if (!values.length) return { count: 0, averageMs: null, medianMs: null, p85Ms: null }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return {
    count: sorted.length,
    averageMs: Math.round(sorted.reduce((sum, v) => sum + v, 0) / sorted.length),
    medianMs: sorted.length % 2 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2),
    p85Ms: percentile(sorted, 0.85)
  }
}

/** Local Monday 00:00 of the week holding `date`. */
export function weekStart(date: Date) {
  const sinceMonday = (date.getDay() + 6) % 7
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - sinceMonday)
}

/** Whether the card was archived at `at`: the last archive toggle before it wins; without any, the current state. */
export function archivedAt(card: Pick<FlowCard, 'archived' | 'events'>, at: Date) {
  const toggles = card.events.filter(e => e.type !== 'moved')
  if (!toggles.length) return card.archived
  let state = toggles[0]!.type === 'unarchived'
  for (const toggle of toggles) {
    if (toggle.at > at) break
    state = toggle.type === 'archived'
  }
  return state
}

function columnAt(segments: ColumnSegment[], at: Date) {
  for (let i = segments.length - 1; i >= 0; i--) {
    if (segments[i]!.start <= at) return segments[i]!.columnId
  }
  return null
}

export interface FlowReport {
  from: string
  to: string
  leadTime: DurationStats
  cycleTime: DurationStats
  completed: { id: number, title: string, boardId: number, completedAt: string, leadMs: number, cycleMs: number | null }[]
  throughput: { week: string, count: number }[]
  /** Stacked bands, from the first stage to the last, one count per day. */
  cfd: { days: string[], bands: { key: string, label: string, color: string, counts: number[] }[] }
}

const CATEGORY_BANDS = [
  { key: 'todo', label: 'A fazer', color: '#94a3b8' },
  { key: 'doing', label: 'Em andamento', color: '#6d5ce8' },
  { key: 'done', label: 'Feito', color: '#16a34a' }
]

/**
 * Lead/cycle time, weekly throughput and cumulative flow over `[from, to)`.
 * With `boardColumns` the CFD has one band per column of that board, otherwise one per column category.
 */
export function buildFlowReport(
  cards: FlowCard[],
  columns: FlowColumn[],
  range: { from: Date, to: Date },
  options: { boardColumns?: FlowColumn[], now?: Date } = {}
): FlowReport {
  const now = options.now ?? new Date()
  const byId = new Map(columns.map(c => [c.id, c]))
  const categoryOf = (id: number) => byId.get(id)?.category

  const completed: FlowReport['completed'] = []
  for (const card of cards) {
    const times = cardFlowTimes(card, categoryOf)
    if (!times.completedAt || times.completedAt < range.from || times.completedAt >= range.to) continue
    completed.push({
      id: card.id,
      title: card.title,
      boardId: card.boardId,
      completedAt: times.completedAt.toISOString(),
      leadMs: times.leadMs!,
      cycleMs: times.cycleMs
    })
  }
  completed.sort((a, b) => b.completedAt.localeCompare(a.completedAt))

  const throughput: FlowReport['throughput'] = []
  for (let week = weekStart(range.from); week < range.to; week = new Date(week.getFullYear(), week.getMonth(), week.getDate() + 7)) {
    throughput.push({ week: dayKey(week), count: 0 })
  }
  for (const item of completed) {
    const key = dayKey(weekStart(new Date(item.completedAt)))
    const bucket = throughput.find(t => t.week === key)
    if (bucket) bucket.count++
  }

  const boardColumns = options.boardColumns
  const bands = boardColumns
    ? [...boardColumns].sort((a, b) => a.position - b.position).map(c => ({ key: String(c.id), label: c.name, color: c.color, counts: [] as number[] }))
    : CATEGORY_BANDS.map(b => ({ ...b, counts: [] as number[] }))
  const bandIndex = new Map(bands.map((b, i) => [b.key, i]))
  const bandOf = (columnId: number) => boardColumns ? String(columnId) : categoryOf(columnId)

  const days: string[] = []
  const segmentsOf = new Map(cards.map(c => [c.id, columnSegments(c)]))
  // days after today are left out, so the chart doesn't drop to zero
  for (let day = new Date(range.from); day < range.to && day <= now && days.length < 400; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    const endOfDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
    const at = new Date(Math.min(endOfDay.getTime() - 1, now.getTime()))
    days.push(dayKey(day))
    const counts = bands.map(() => 0)
    for (const card of cards) {
      if (card.createdAt > at || archivedAt(card, at)) continue
      const columnId = columnAt(segmentsOf.get(card.id)!, at)
      const key = columnId === null ? undefined : bandOf(columnId)
      const index = key === undefined ? undefined : bandIndex.get(key)
      if (index !== undefined) counts[index]!++
    }
    counts.forEach((count, i) => bands[i]!.counts.push(count))
  }

  return {
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    leadTime: durationStats(completed.map(c => c.leadMs)),
    cycleTime: durationStats(completed.flatMap(c => c.cycleMs === null ? [] : [c.cycleMs])),
    completed,
    throughput,
    cfd: { days, bands }
  }
}

export interface ActorActivity {
  actor: string | null
  eventType: string
  cardId: number
  toColumnId?: number
}

export interface ActorRow {
  /** null is the user (web UI). */
  actor: string | null
  created: number
  moved: number
  completed: number
  comments: number
  trackedMs: number
}

/** Cards created/moved/completed, comments and tracked time per actor, the user first, then the busiest agents. */
export function aggregateByActor(
  activity: ActorActivity[],
  entries: { actor: string | null, durationMs: number }[],
  categoryOf: (columnId: number) => string | undefined
): ActorRow[] {
  const rows = new Map<string | null, ActorRow>()
  const row = (actor: string | null) => {
    let found = rows.get(actor)
    if (!found) rows.set(actor, found = { actor, created: 0, moved: 0, completed: 0, comments: 0, trackedMs: 0 })
    return found
  }

  for (const event of activity) {
    if (event.eventType === 'card_created') row(event.actor).created++
    else if (event.eventType === 'comment_added') row(event.actor).comments++
    else if (event.eventType === 'moved_column') {
      const target = row(event.actor)
      target.moved++
      if (event.toColumnId !== undefined && categoryOf(event.toColumnId) === 'done') target.completed++
    }
  }
  for (const entry of entries) row(entry.actor).trackedMs += entry.durationMs

  return [...rows.values()].sort((a, b) => {
    if (a.actor === null) return -1
    if (b.actor === null) return 1
    return (b.created + b.moved + b.comments) - (a.created + a.moved + a.comments) || b.trackedMs - a.trackedMs
  })
}
