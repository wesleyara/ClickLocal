import { access, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDb, seedBoard } from '../test/testDb'

let t: Awaited<ReturnType<typeof createTestDb>>
let trash: typeof import('./trash')

beforeAll(async () => {
  t = await createTestDb()
  trash = await import('./trash')
}, 60_000)
beforeEach(() => t.reset())
afterAll(() => t.close())

const DAY = 24 * 60 * 60 * 1000
const exists = (path: string) => access(path).then(() => true, () => false)

describe('trash service', () => {
  it('soft deletes a card tree and restores it with ids, comments, hours and dependencies', async () => {
    const s = await seedBoard(t.db)
    const parent = await s.card('parent')
    const child = await s.card('child', { parentId: parent.id })
    const blocker = await s.card('blocker')
    await t.db.comment.create({ data: { cardId: child.id, body: 'note' } })
    await t.db.timeEntry.create({ data: { cardId: parent.id, startedAt: new Date(), endedAt: new Date(), durationMs: 5000, source: 'manual' } })
    await t.db.cardDependency.create({ data: { cardId: parent.id, blockerId: blocker.id } })

    const item = await trash.trashCard(parent.id)
    expect(item.cardCount).toBe(2)
    expect(await t.db.card.count()).toBe(1)
    expect((await trash.listTrash()).map(i => i.title)).toEqual(['parent'])

    await trash.restoreTrashItem(item.id)
    expect((await t.db.card.findUniqueOrThrow({ where: { id: child.id } })).parentId).toBe(parent.id)
    expect(await t.db.comment.count({ where: { cardId: child.id } })).toBe(1)
    expect(await t.db.timeEntry.count({ where: { cardId: parent.id } })).toBe(1)
    expect(await t.db.cardDependency.count()).toBe(1)
    expect(await trash.listTrash()).toEqual([])
  })

  it('restores a whole board with its columns, tags and cards', async () => {
    const s = await seedBoard(t.db, 'Roadmap')
    const card = await s.card('task')
    const tag = await t.db.tag.create({ data: { boardId: s.board.id, name: 'bug', color: '#ff0000' } })
    await t.db.cardTag.create({ data: { cardId: card.id, tagId: tag.id } })

    const item = await trash.trashBoard(s.board.id)
    expect(await t.db.board.count()).toBe(0)

    await trash.restoreTrashItem(item.id)
    expect(await t.db.boardColumn.count({ where: { boardId: s.board.id } })).toBe(3)
    expect(await t.db.cardTag.count({ where: { cardId: card.id, tagId: tag.id } })).toBe(1)
  })

  it('restores a card to the first column when its own column is gone', async () => {
    const s = await seedBoard(t.db)
    const card = await s.card('task', { columnId: s.doing.id })
    const item = await trash.trashCard(card.id)
    await trash.trashColumn(s.doing.id)

    await trash.restoreTrashItem(item.id)
    expect((await t.db.card.findUniqueOrThrow({ where: { id: card.id } })).columnId).toBe(s.todo.id)
  })

  it('purges only expired items, along with their attachment files', async () => {
    const s = await seedBoard(t.db)
    const old = await s.card('old')
    const recent = await s.card('recent')
    const file = join(t.dir, 'data', 'uploads', 'old.png')
    await mkdir(join(t.dir, 'data', 'uploads'), { recursive: true })
    await writeFile(file, 'x')
    await t.db.attachment.create({ data: { cardId: old.id, storageKey: 'old.png', fileName: 'old.png', mimeType: 'image/png', size: 1 } })

    const oldItem = await trash.trashCard(old.id)
    await trash.trashCard(recent.id)
    await t.db.trashItem.update({ where: { id: oldItem.id }, data: { deletedAt: new Date(Date.now() - 31 * DAY) } })

    expect(await trash.purgeExpiredTrash()).toEqual({ deleted: 1 })
    expect((await trash.listTrash()).map(i => i.title)).toEqual(['recent'])
    expect(await exists(file)).toBe(false)
  })

  it('reports an unknown item', async () => {
    await expect(trash.restoreTrashItem(999)).rejects.toBeInstanceOf(trash.TrashItemNotFoundError)
    await expect(trash.deleteTrashItem(999)).rejects.toBeInstanceOf(trash.TrashItemNotFoundError)
  })
})
