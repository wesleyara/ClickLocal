import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTestDb, seedBoard } from '../test/testDb'

let t: Awaited<ReturnType<typeof createTestDb>>
let searchCards: typeof import('./search')['searchCards']
let s: Awaited<ReturnType<typeof seedBoard>>
let other: Awaited<ReturnType<typeof seedBoard>>
let login: number

const now = new Date(2026, 5, 15, 12)

beforeAll(async () => {
  t = await createTestDb()
  searchCards = (await import('./search')).searchCards
  s = await seedBoard(t.db, 'Main')
  other = await seedBoard(t.db, 'Other')
  const first = await s.card('Login page', { priority: 'low', dueDate: new Date(2026, 5, 10) })
  login = first.id
  const payment = await s.card('Payment', { priority: 'urgent', dueDate: new Date(2026, 5, 16) })
  await t.db.comment.create({ data: { cardId: payment.id, body: 'depends on the login flow' } })
  await t.db.cardDependency.create({ data: { cardId: payment.id, blockerId: first.id } })
  const tag = await t.db.tag.create({ data: { boardId: s.board.id, name: 'bug', color: '#ff0000' } })
  await t.db.cardTag.create({ data: { cardId: first.id, tagId: tag.id } })
  await s.card('Old', { archived: true })
  await other.card('Elsewhere', { description: 'login elsewhere' })
}, 60_000)
afterAll(() => t.close())

const titles = async (query: Parameters<typeof searchCards>[0]) =>
  (await searchCards(query, now)).cards.map(c => c.title).sort()

describe('search service', () => {
  it('matches title, description, comments and #id', async () => {
    expect(await titles({ q: 'login' })).toEqual(['Elsewhere', 'Login page', 'Payment'])
    expect(await titles({ q: `#${login}` })).toEqual(['Login page'])
  })

  it('combines filters and hides archived cards by default', async () => {
    expect(await titles({ boardId: s.board.id })).toEqual(['Login page', 'Payment'])
    expect(await titles({ boardId: s.board.id, includeArchived: true })).toContain('Old')
    expect(await titles({ excludeBoardIds: [s.board.id] })).toEqual(['Elsewhere'])
    expect(await titles({ tagNames: ['bug'] })).toEqual(['Login page'])
    expect(await titles({ blocked: true })).toEqual(['Payment'])
    expect(await titles({ due: 'overdue' })).toEqual(['Login page'])
    expect(await titles({ due: 'week' })).toEqual(['Payment'])
  })

  it('sorts by priority and paginates', async () => {
    const page = await searchCards({ boardId: s.board.id, sort: 'priority', limit: 1, offset: 1 }, now)
    expect(page.total).toBe(2)
    expect(page.cards.map(c => c.title)).toEqual(['Login page'])
  })
})
