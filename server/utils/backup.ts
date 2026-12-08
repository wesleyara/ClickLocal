import { isAbsolute, resolve } from 'node:path'

export const DB_ENTRY = 'clicklocal.db'
export const MANIFEST_ENTRY = 'manifest.json'
export const UPLOADS_PREFIX = 'uploads/'

/** Safety ceiling for an uploaded backup and for what it expands to. Restoring never buffers the data in memory. */
export const MAX_RESTORE_BYTES = 20 * 1024 * 1024 * 1024
export const KEEP_PRE_RESTORE = 3

const UPLOAD_NAME = /^[\w.-]+$/

/** Raised for problems the user can fix (bad zip, incompatible backup) — endpoints turn it into a 400. */
export class BackupError extends Error {}

export interface BackupManifest {
  app: string
  createdAt: string
  migrations: string[]
}

/** Prisma resolves a relative `file:` URL against the schema's directory (`prisma/`), not the cwd. */
export function resolveDbPath(url = process.env.DATABASE_URL) {
  if (!url?.startsWith('file:')) {
    throw new BackupError('DATABASE_URL precisa ser um arquivo SQLite (file:...)')
  }
  const path = url.slice('file:'.length).split('?')[0]!
  return isAbsolute(path) ? path : resolve(process.cwd(), 'prisma', path)
}

/** Classifies a zip entry; anything outside the backup layout (or with an unsafe name) is rejected. */
export function classifyEntry(name: string): { kind: 'db' | 'manifest' | 'dir' } | { kind: 'upload', fileName: string } {
  if (name === DB_ENTRY) return { kind: 'db' }
  if (name === MANIFEST_ENTRY) return { kind: 'manifest' }
  if (name === UPLOADS_PREFIX) return { kind: 'dir' }

  if (name.startsWith(UPLOADS_PREFIX)) {
    const fileName = name.slice(UPLOADS_PREFIX.length)
    if (UPLOAD_NAME.test(fileName) && fileName !== '.' && fileName !== '..') {
      return { kind: 'upload', fileName }
    }
  }
  throw new BackupError(`O .zip contém uma entrada inesperada ou insegura: "${name}"`)
}

export interface DbInspection {
  integrity: string
  tables: string[]
  migrations: string[]
}

const CORE_TABLES = ['boards', 'board_columns', 'cards', 'attachments']

/** Pure decision step: `null` means the backup can be restored, otherwise the reason it can't. */
export function checkCompatibility(backup: DbInspection, live: Pick<DbInspection, 'tables' | 'migrations'>) {
  if (backup.integrity !== 'ok') {
    return { error: 'O banco do backup está corrompido (integrity_check falhou)' }
  }

  const missingCore = CORE_TABLES.filter(table => !backup.tables.includes(table))
  if (missingCore.length) {
    return { error: `Não parece um backup do ClickLocal: faltam as tabelas ${missingCore.join(', ')}` }
  }

  const liveMigrations = new Set(live.migrations)
  const newer = backup.migrations.filter(name => !liveMigrations.has(name))
  if (newer.length) {
    return { error: 'O backup foi gerado por uma versão mais nova do ClickLocal. Atualize o app antes de restaurar' }
  }

  const needsMigration = live.migrations.some(name => !backup.migrations.includes(name))
  if (!needsMigration) {
    const missingTables = live.tables.filter(table => !backup.tables.includes(table))
    if (missingTables.length) {
      return { error: `O banco do backup está incompleto: faltam as tabelas ${missingTables.join(', ')}` }
    }
  }

  return { needsMigration }
}

/** Automatic backups (`auto-*.zip`) kept by `selectAutoBackupsToDelete`: one per day for this many days... */
export const KEEP_DAILY = 7
/** ...plus the newest of each of this many older weeks. */
export const KEEP_WEEKLY = 4
export const AUTO_PREFIX = 'auto-'
export const PRE_MIGRATE_PREFIX = 'pre-migrate-'
export const PRE_RESTORE_PREFIX = 'pre-restore-'

/** Files the app writes to data/backups. Anything else there is ignored (and never served). */
const STORED_BACKUP = /^(auto|manual|pre-restore|pre-migrate)-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.(zip|db)$/

export function backupTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-')
}

/** Kind and creation time of a backup file name, or `null` if it isn't one the app wrote. */
export function parseBackupName(name: string) {
  const match = STORED_BACKUP.exec(name)
  if (!match) return null
  const [, kind, day, hh, mm, ss, ms] = match
  return {
    kind: kind as 'auto' | 'manual' | 'pre-restore' | 'pre-migrate',
    createdAt: new Date(`${day}T${hh}:${mm}:${ss}.${ms}Z`)
  }
}

/** ISO-8601 week key (e.g. "2026-W49"), so a week never straddles two keys at a year boundary. */
function isoWeek(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const weekday = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - weekday)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** True when there's no automatic backup from the current (UTC) day yet. */
export function isDailyBackupDue(names: string[], now = new Date()) {
  const today = now.toISOString().slice(0, 10)
  return !names.some(name => name.startsWith(AUTO_PREFIX) && parseBackupName(name)?.createdAt.toISOString().slice(0, 10) === today)
}

/**
 * Retention for automatic backups: the newest backup of each of the last `daily` days that have one, then the newest of
 * each of the next `weekly` older weeks with no daily backup kept. Returns the names to delete; other kinds of file are never touched.
 */
export function selectAutoBackupsToDelete(names: string[], daily = KEEP_DAILY, weekly = KEEP_WEEKLY) {
  const autos = names
    .filter(name => name.startsWith(AUTO_PREFIX))
    .map(name => ({ name, createdAt: parseBackupName(name)?.createdAt }))
    .filter((b): b is { name: string, createdAt: Date } => !!b.createdAt)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())

  const keep = new Set<string>()
  const days = new Set<string>()
  for (const backup of autos) {
    const day = backup.createdAt.toISOString().slice(0, 10)
    if (days.size >= daily) break
    if (days.has(day)) continue
    days.add(day)
    keep.add(backup.name)
  }

  // Weeks that already have a daily backup don't use up one of the weekly slots.
  const coveredWeeks = new Set(autos.filter(b => keep.has(b.name)).map(b => isoWeek(b.createdAt)))
  let weeklyKept = 0
  for (const backup of autos) {
    if (weeklyKept >= weekly) break
    if (keep.has(backup.name) || days.has(backup.createdAt.toISOString().slice(0, 10))) continue
    const week = isoWeek(backup.createdAt)
    if (coveredWeeks.has(week)) continue
    coveredWeeks.add(week)
    keep.add(backup.name)
    weeklyKept++
  }

  return autos.filter(b => !keep.has(b.name)).map(b => b.name)
}
