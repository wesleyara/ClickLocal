import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * A throwaway SQLite database with the real migrations, in its own working directory so uploads and backups never touch
 * the project's `data/`. Call it before importing any service: they read the cwd and DATABASE_URL when first loaded.
 */
export async function createTestDb() {
  const root = process.cwd()
  const dir = await mkdtemp(join(tmpdir(), 'clicklocal-test-'))
  process.env.DATABASE_URL = `file:${join(dir, 'test.db')}`
  execFileSync(resolve(root, 'node_modules/.bin/prisma'), ['migrate', 'deploy', '--schema', resolve(root, 'prisma/schema.prisma')], { stdio: 'pipe' })
  process.chdir(dir)

  const { db } = await import('../utils/db')

  return {
    db,
    dir,
    async reset() {
      // deleting boards cascades to columns, cards and everything under them
      await db.trashItem.deleteMany()
      await db.board.deleteMany()
    },
    async close() {
      await db.$disconnect()
      process.chdir(root)
      await rm(dir, { recursive: true, force: true })
    }
  }
}

/** A board with one column per category. */
export async function seedBoard(db: Awaited<ReturnType<typeof createTestDb>>['db'], name = 'Board') {
  const board = await db.board.create({ data: { name, position: 1000 } })
  const column = (title: string, category: string, position: number) =>
    db.boardColumn.create({ data: { boardId: board.id, name: title, category, position, color: '#000000' } })
  const todo = await column('TO-DO', 'todo', 1000)
  const doing = await column('Doing', 'doing', 2000)
  const done = await column('Done', 'done', 3000)
  const card = (title: string, data: Record<string, unknown> = {}) =>
    db.card.create({ data: { columnId: todo.id, title, position: 1000, ...data } })
  return { board, todo, doing, done, card }
}
