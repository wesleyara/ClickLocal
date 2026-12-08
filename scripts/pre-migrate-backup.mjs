#!/usr/bin/env node
// Runs right before `prisma migrate deploy` (container start and `npm run db:deploy`). When there are migrations still
// to apply, it saves a copy of the database to <data>/backups/pre-migrate-<date>.db so a bad migration can be undone by
// putting that file back. It never blocks the start-up: on any failure it warns and lets the migration run.
import { copyFile, mkdir, readdir, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const KEEP = 3
const PREFIX = 'pre-migrate-'

function resolveDbPath(url = process.env.DATABASE_URL) {
  if (!url?.startsWith('file:')) return null
  const path = url.slice('file:'.length).split('?')[0]
  // Prisma resolves a relative `file:` URL against the schema's directory, not the cwd.
  return isAbsolute(path) ? path : resolve(process.cwd(), 'prisma', path)
}

async function pendingMigrations(dbPath) {
  const dirs = (await readdir(join(process.cwd(), 'prisma', 'migrations'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath, { readOnly: true })
    try {
      const applied = new Set(db.prepare('SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL').all().map(row => row.migration_name))
      return dirs.filter(name => !applied.has(name))
    } finally {
      db.close()
    }
  } catch {
    // No node:sqlite (old Node) or no migrations table yet: can't tell, so take the backup anyway.
    return dirs
  }
}

async function snapshot(dbPath, target) {
  try {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbPath)
    try {
      db.exec(`VACUUM INTO '${target.replace(/'/g, `''`)}'`)
      return
    } finally {
      db.close()
    }
  } catch {
    // Nothing else has the database open before the migration, so a plain copy is consistent too.
    await copyFile(dbPath, target)
  }
}

async function main() {
  const dbPath = resolveDbPath()
  if (!dbPath || !(await stat(dbPath).catch(() => null))) return

  const pending = await pendingMigrations(dbPath)
  if (!pending.length) return

  const dir = join(dirname(dbPath), 'backups')
  await mkdir(dir, { recursive: true })
  const target = join(dir, `${PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}.db`)
  await snapshot(dbPath, target)
  console.info(`[clicklocal] ${pending.length} migração(ões) pendente(s); cópia do banco salva em ${target}`)

  const old = (await readdir(dir)).filter(name => name.startsWith(PREFIX)).sort().reverse().slice(KEEP)
  await Promise.all(old.map(name => unlink(join(dir, name)).catch(() => {})))
}

main().catch((error) => {
  console.warn('[clicklocal] não foi possível salvar a cópia antes da migração:', error?.message ?? error)
})
