import { describe, expect, it } from 'vitest'
import {
  aggregateByActor,
  archivedAt,
  buildFlowReport,
  cardFlowTimes,
  columnSegments,
  durationStats,
  weekStart,
  type FlowCard,
  type FlowColumn
} from './metrics'

const HOUR = 3_600_000
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour)

// 1 todo, 2 doing, 3 done, 4 done (archive-like)
const COLUMNS: FlowColumn[] = [
  { id: 1, boardId: 1, name: 'A fazer', color: '#111111', category: 'todo', position: 1 },
  { id: 2, boardId: 1, name: 'Fazendo', color: '#222222', category: 'doing', position: 2 },
  { id: 3, boardId: 1, name: 'Feito', color: '#333333', category: 'done', position: 3 },
  { id: 4, boardId: 1, name: 'Entregue', color: '#444444', category: 'done', position: 4 }
]
const categoryOf = (id: number) => COLUMNS.find(c => c.id === id)?.category

function card(overrides: Partial<FlowCard> = {}): FlowCard {
  return { id: 1, title: 'Card', boardId: 1, createdAt: at(1), columnId: 1, archived: false, events: [], ...overrides }
}
const move = (day: number, fromColumnId: number, toColumnId: number, hour = 9) =>
  ({ at: at(day, hour), type: 'moved' as const, fromColumnId, toColumnId })

describe('columnSegments', () => {
  it('starts in the first move\'s origin column', () => {
    const segments = columnSegments(card({ columnId: 3, events: [move(2, 1, 2), move(3, 2, 3)] }))
    expect(segments.map(s => s.columnId)).toEqual([1, 2, 3])
    expect(segments[0]!.start).toEqual(at(1))
    expect(segments[2]!.end).toBeNull()
  })

  it('is a single open segment without moves', () => {
    expect(columnSegments(card({ columnId: 2 }))).toEqual([{ columnId: 2, start: at(1), end: null }])
  })
})

describe('cardFlowTimes', () => {
  it('measures lead from creation and cycle from the first doing entry', () => {
    const times = cardFlowTimes(card({ columnId: 3, events: [move(2, 1, 2), move(2, 2, 1, 12), move(3, 1, 2), move(4, 2, 3)] }), categoryOf)
    expect(times.completedAt).toEqual(at(4))
    expect(times.leadMs).toBe(3 * 24 * HOUR)
    expect(times.cycleMs).toBe(2 * 24 * HOUR)
  })

  it('keeps the first done time across done columns', () => {
    const times = cardFlowTimes(card({ columnId: 4, events: [move(2, 1, 3), move(5, 3, 4)] }), categoryOf)
    expect(times.completedAt).toEqual(at(2))
    expect(times.cycleMs).toBeNull()
  })

  it('uses the latest completion of a reopened card', () => {
    const times = cardFlowTimes(card({ columnId: 3, events: [move(2, 1, 3), move(3, 3, 2), move(4, 2, 3)] }), categoryOf)
    expect(times.completedAt).toEqual(at(4))
    expect(times.cycleMs).toBe(24 * HOUR)
  })

  it('is empty for a card that is not done', () => {
    expect(cardFlowTimes(card({ columnId: 2, events: [move(2, 1, 2)] }), categoryOf).completedAt).toBeNull()
  })
})

describe('durationStats', () => {
  it('computes average, median and p85', () => {
    expect(durationStats([4, 1, 3, 2])).toEqual({ count: 4, averageMs: 3, medianMs: 3, p85Ms: 4 })
    expect(durationStats([5])).toEqual({ count: 1, averageMs: 5, medianMs: 5, p85Ms: 5 })
  })

  it('is null without values', () => {
    expect(durationStats([]).medianMs).toBeNull()
  })
})

describe('weekStart', () => {
  it('goes back to Monday', () => {
    expect(weekStart(new Date(2026, 11, 13, 18))).toEqual(new Date(2026, 11, 7)) // Sunday
    expect(weekStart(new Date(2026, 11, 7, 1))).toEqual(new Date(2026, 11, 7))
  })
})

describe('archivedAt', () => {
  it('follows the archive toggles', () => {
    const c = card({ archived: true, events: [{ at: at(3), type: 'archived' }] })
    expect(archivedAt(c, at(2))).toBe(false)
    expect(archivedAt(c, at(4))).toBe(true)
  })

  it('falls back to the current state without toggles', () => {
    expect(archivedAt(card({ archived: true }), at(2))).toBe(true)
  })
})

describe('buildFlowReport', () => {
  const cards = [
    card({ id: 1, columnId: 3, events: [move(2, 1, 2), move(3, 2, 3)] }),
    card({ id: 2, columnId: 3, events: [move(9, 1, 3)] }),
    card({ id: 3, columnId: 2, createdAt: at(2), events: [move(4, 1, 2)] })
  ]
  const range = { from: new Date(2026, 11, 1), to: new Date(2026, 11, 11) }
  const report = buildFlowReport(cards, COLUMNS, range, { now: new Date(2026, 11, 10, 12) })

  it('lists cards completed in the range, newest first', () => {
    expect(report.completed.map(c => c.id)).toEqual([2, 1])
    expect(report.leadTime.count).toBe(2)
    expect(report.cycleTime.count).toBe(1)
  })

  it('counts throughput per Monday week', () => {
    expect(report.throughput).toEqual([
      { week: '2026-11-30', count: 1 },
      { week: '2026-12-07', count: 1 }
    ])
  })

  it('stacks the CFD per category up to today', () => {
    expect(report.cfd.days).toHaveLength(10)
    const [todo, doing, done] = report.cfd.bands
    // end of Dec 3: card 1 done, card 2 todo, card 3 todo
    expect([todo!.counts[2], doing!.counts[2], done!.counts[2]]).toEqual([2, 0, 1])
    // end of Dec 10: card 3 doing, others done
    expect([todo!.counts[9], doing!.counts[9], done!.counts[9]]).toEqual([0, 1, 2])
  })

  it('has one band per board column when asked', () => {
    const byColumn = buildFlowReport(cards, COLUMNS, range, { now: new Date(2026, 11, 10, 12), boardColumns: COLUMNS })
    expect(byColumn.cfd.bands.map(b => b.label)).toEqual(['A fazer', 'Fazendo', 'Feito', 'Entregue'])
  })
})

describe('aggregateByActor', () => {
  it('counts per actor with the user first', () => {
    const rows = aggregateByActor(
      [
        { actor: 'claude-code/App', eventType: 'card_created', cardId: 1 },
        { actor: 'claude-code/App', eventType: 'moved_column', cardId: 1, toColumnId: 3 },
        { actor: null, eventType: 'moved_column', cardId: 2, toColumnId: 2 },
        { actor: null, eventType: 'comment_added', cardId: 2 }
      ],
      [{ actor: 'claude-code/App', durationMs: HOUR }, { actor: null, durationMs: 2 * HOUR }],
      categoryOf
    )
    expect(rows).toEqual([
      { actor: null, created: 0, moved: 1, completed: 0, comments: 1, trackedMs: 2 * HOUR },
      { actor: 'claude-code/App', created: 1, moved: 1, completed: 1, comments: 0, trackedMs: HOUR }
    ])
  })
})
