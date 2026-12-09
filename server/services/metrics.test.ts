import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, seedBoard } from '../test/testDb'

let t: Awaited<ReturnType<typeof createTestDb>>
let metrics: typeof import('./metrics')
let s: Awaited<ReturnType<typeof seedBoard>>

const DAY = 24 * 60 * 60 * 1000
const now = Date.now()
const ago = (days: number) => new Date(now - days * DAY)
const range = { from: ago(30), to: new Date(now + DAY) }

beforeAll(async () => {
  t = await createTestDb()
  metrics = await import('./metrics')
  s = await seedBoard(t.db)
  const done = await s.card('done', { columnId: s.done.id, createdAt: ago(10) })
  const move = (fromColumnId: number, toColumnId: number, days: number, actor: string | null) => t.db.activityLogEntry.create({
    data: { cardId: done.id, eventType: 'moved_column', payload: JSON.stringify({ fromColumnId, toColumnId }), createdAt: ago(days), actor }
  })
  await move(s.todo.id, s.doing.id, 6, 'agent/x')
  await move(s.doing.id, s.done.id, 2, 'agent/x')

  const blocker = await s.card('blocker')
  const late = await s.card('late', { dueDate: ago(3) })
  await t.db.cardDependency.create({ data: { cardId: late.id, blockerId: blocker.id } })
  await t.db.timeEntry.create({ data: { cardId: done.id, startedAt: ago(1), endedAt: ago(1), durationMs: 60_000, source: 'manual' } })
}, 60_000)
afterAll(() => t.close())

describe('metrics service', () => {
  it('derives lead and cycle time from the activity log', async () => {
    const report = await metrics.getFlowReport(range, s.board.id)
    expect(report.completed).toMatchObject([{ title: 'done', leadMs: 8 * DAY, cycleMs: 4 * DAY }])
  })

  it('splits activity and hours by actor', async () => {
    const { actors } = await metrics.getActorReport(range)
    expect(actors.find(a => a.actor === 'agent/x')).toMatchObject({ moved: 2, completed: 1 })
    expect(actors.find(a => a.actor === null)).toBeDefined()
  })

  it('summarizes each board for the home page', async () => {
    const { boards } = await metrics.getDashboard(ago(7))
    expect(boards).toMatchObject([{ boardId: s.board.id, open: 2, overdue: 1, blocked: 1, weekMs: 60_000, runningTimer: null }])
  })
})
