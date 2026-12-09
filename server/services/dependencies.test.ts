import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDb, seedBoard } from '../test/testDb'

let t: Awaited<ReturnType<typeof createTestDb>>
let deps: typeof import('./dependencies')

beforeAll(async () => {
  t = await createTestDb()
  deps = await import('./dependencies')
}, 60_000)
beforeEach(() => t.reset())
afterAll(() => t.close())

describe('dependencies service', () => {
  it('blocks until the blocker is done, and logs changes once', async () => {
    const s = await seedBoard(t.db)
    const a = await s.card('a')
    const b = await s.card('b')

    await deps.addDependency(a.id, b.id)
    expect((await deps.addDependency(a.id, b.id)).blocked).toBe(true)
    expect((await deps.listDependencies(b.id)).blocking.map(c => c.id)).toEqual([a.id])
    expect(await t.db.activityLogEntry.count({ where: { eventType: 'dependency_added' } })).toBe(1)

    await t.db.card.update({ where: { id: b.id }, data: { columnId: s.done.id } })
    expect((await deps.listDependencies(a.id)).blocked).toBe(false)
    expect((await deps.removeDependency(a.id, b.id)).blockedBy).toEqual([])
  })

  it('refuses self, unknown cards and indirect cycles', async () => {
    const s = await seedBoard(t.db)
    const a = await s.card('a')
    const b = await s.card('b')
    const c = await s.card('c')
    await deps.addDependency(a.id, b.id)
    await deps.addDependency(b.id, c.id)

    await expect(deps.addDependency(a.id, a.id)).rejects.toBeInstanceOf(deps.DependencyError)
    await expect(deps.addDependency(a.id, 9999)).rejects.toThrow(/não encontrado/)
    await expect(deps.addDependency(c.id, a.id)).rejects.toThrow(/ciclo/)
  })

  it('warns only when a blocked card moves forward', async () => {
    const s = await seedBoard(t.db)
    const a = await s.card('a')
    const b = await s.card('b')
    await deps.addDependency(a.id, b.id)

    expect(await deps.blockedMoveWarnings([{ cardId: a.id, fromColumnId: s.todo.id, toColumnId: s.doing.id }]))
      .toMatchObject([{ cardId: a.id, blockedBy: [b.id] }])
    expect(await deps.blockedMoveWarnings([{ cardId: a.id, fromColumnId: s.doing.id, toColumnId: s.todo.id }])).toEqual([])
  })
})
