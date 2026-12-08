import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readdir, rename, rm, stat, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import { PrismaClient } from '@prisma/client'
import { ZipArchive, type ZipEntryData } from 'archiver'
import {
  AUTO_PREFIX,
  BackupError,
  DB_ENTRY,
  KEEP_PRE_RESTORE,
  MANIFEST_ENTRY,
  MAX_RESTORE_BYTES,
  PRE_RESTORE_PREFIX,
  UPLOADS_PREFIX,
  backupTimestamp,
  checkCompatibility,
  isDailyBackupDue,
  parseBackupName,
  resolveDbPath,
  selectAutoBackupsToDelete,
  type BackupManifest,
  type DbInspection
} from '../utils/backup'
import { extractBackupZip, byteLimit } from '../utils/backupZip'
import { db } from '../utils/db'
import { UPLOAD_DIR } from '../utils/storage'

const run = promisify(execFile)

const DATA_DIR = join(process.cwd(), 'data')
const BACKUPS_DIR = join(DATA_DIR, 'backups')

let restoring = false
let autoBackupRunning = false

export function isRestoring() {
  return restoring
}

function timestamp() {
  return backupTimestamp()
}

async function listUploads() {
  return readdir(UPLOAD_DIR).catch(() => [] as string[])
}

async function inspect(client: Pick<PrismaClient, '$queryRawUnsafe'>): Promise<DbInspection> {
  const [integrity] = await client.$queryRawUnsafe<{ integrity_check: string }[]>('PRAGMA integrity_check')
  const tables = await client.$queryRawUnsafe<{ name: string }[]>(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`
  )
  const migrations = await client
    .$queryRawUnsafe<{ migration_name: string }[]>('SELECT migration_name FROM _prisma_migrations')
    .catch(() => [])

  return {
    integrity: integrity?.integrity_check ?? 'unknown',
    tables: tables.map(row => row.name),
    migrations: migrations.map(row => row.migration_name)
  }
}

/** Builds a `clicklocal-backup-<date>.zip` (consistent DB snapshot + uploads) in a temp dir under data/. The caller deletes `dir` when done. */
export async function createBackupFile() {
  // Built next to the data (not in /tmp) so a large backup uses the volume's space, not RAM or a small tmpfs.
  await mkdir(DATA_DIR, { recursive: true })
  const dir = await mkdtemp(join(DATA_DIR, '.backup-'))
  const snapshotPath = join(dir, DB_ENTRY)
  const fileName = `clicklocal-backup-${timestamp()}.zip`
  const zipPath = join(dir, fileName)

  // VACUUM INTO writes a consistent copy even while the app keeps using the database.
  await db.$executeRawUnsafe(`VACUUM INTO '${snapshotPath.replace(/'/g, `''`)}'`)

  const uploads = await listUploads()
  const live = await inspect(db)
  const manifest: BackupManifest = { app: 'clicklocal', createdAt: new Date().toISOString(), migrations: live.migrations }

  const archive = new ZipArchive({ zlib: { level: 6 } })
  const written = pipeline(archive, createWriteStream(zipPath))

  archive.append(JSON.stringify(manifest, null, 2), { name: MANIFEST_ENTRY })
  archive.file(snapshotPath, { name: DB_ENTRY })
  // Images/videos are already compressed, so they are stored as-is.
  for (const name of uploads) {
    // `file()` is typed with EntryData, but the zip plugin also honors `store` there.
    const entry: ZipEntryData = { name: `${UPLOADS_PREFIX}${name}`, store: true }
    archive.file(join(UPLOAD_DIR, name), entry)
  }

  await Promise.all([archive.finalize(), written])

  await unlink(snapshotPath)
  return { dir, zipPath, fileName }
}

async function moveFile(from: string, to: string) {
  try {
    await rename(from, to)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error
    await copyFile(from, to)
    await unlink(from)
  }
}

async function savePreRestoreBackup() {
  const { dir, zipPath } = await createBackupFile()
  try {
    await mkdir(BACKUPS_DIR, { recursive: true })
    const target = join(BACKUPS_DIR, `${PRE_RESTORE_PREFIX}${timestamp()}.zip`)
    await moveFile(zipPath, target)

    const old = (await readdir(BACKUPS_DIR))
      .filter(name => name.startsWith(PRE_RESTORE_PREFIX) && name.endsWith('.zip'))
      .sort()
      .reverse()
      .slice(KEEP_PRE_RESTORE)
    await Promise.all(old.map(name => unlink(join(BACKUPS_DIR, name))))

    return target
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export interface RestoreResult {
  cards: number
  boards: number
  uploads: number
  missingUploads: number
  migrated: boolean
  preRestoreFile: string
}

/**
 * Streams the uploaded zip to disk, validates it, backs up the current data, then swaps the database and uploads
 * for the zip's content. Nothing is buffered in memory, so the backup size is only limited by disk space.
 */
export async function restoreBackup(upload: Readable): Promise<RestoreResult> {
  if (restoring) throw new BackupError('Já existe uma restauração em andamento')
  if (autoBackupRunning) throw new BackupError('Um backup automático está em andamento. Tente de novo em instantes')
  restoring = true

  const dbPath = resolveDbPath()
  const workDir = join(DATA_DIR, `.restore-${Date.now()}`)
  const stagedDir = join(workDir, 'staged')

  try {
    await mkdir(workDir, { recursive: true })
    const zipPath = join(workDir, 'upload.zip')
    await pipeline(upload, byteLimit({ total: 0 }, MAX_RESTORE_BYTES), createWriteStream(zipPath))

    const backup = await extractBackupZip(zipPath, stagedDir, MAX_RESTORE_BYTES)
    await unlink(zipPath)
    const stagedDb = join(stagedDir, DB_ENTRY)
    const stagedUploads = join(stagedDir, 'uploads')

    const candidate = new PrismaClient({ datasourceUrl: `file:${stagedDb}` })
    let counts: { cards: number, boards: number, storageKeys: string[] }
    let verdict: ReturnType<typeof checkCompatibility>
    try {
      const inspected = await inspect(candidate).catch(() => {
        throw new BackupError('O arquivo do banco no .zip não é um SQLite válido')
      })
      verdict = checkCompatibility(inspected, await inspect(db))
      if ('error' in verdict) throw new BackupError(verdict.error!)

      const [cards] = await candidate.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM cards')
      const [boards] = await candidate.$queryRawUnsafe<{ n: number }[]>('SELECT COUNT(*) AS n FROM boards')
      const attachments = await candidate.$queryRawUnsafe<{ storage_key: string }[]>('SELECT storage_key FROM attachments')
      counts = {
        cards: Number(cards?.n ?? 0),
        boards: Number(boards?.n ?? 0),
        storageKeys: attachments.map(row => row.storage_key)
      }
    } finally {
      await candidate.$disconnect()
    }

    const preRestoreFile = await savePreRestoreBackup()

    // Point of no return: the live database is replaced. Prisma reconnects lazily on the next query.
    await db.$disconnect()
    await moveFile(stagedDb, dbPath)
    await Promise.all(['-wal', '-shm', '-journal'].map(suffix => rm(`${dbPath}${suffix}`, { force: true })))

    const previousUploads = join(workDir, 'previous-uploads')
    await rename(UPLOAD_DIR, previousUploads).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
    })
    await rename(stagedUploads, UPLOAD_DIR)

    const needsMigration = 'needsMigration' in verdict && verdict.needsMigration
    if (needsMigration) {
      await run('npx', ['prisma', 'migrate', 'deploy'], { cwd: process.cwd() })
    }

    const uploadNames = new Set(backup.uploads)
    return {
      cards: counts.cards,
      boards: counts.boards,
      uploads: backup.uploads.length,
      missingUploads: counts.storageKeys.filter(key => !uploadNames.has(key)).length,
      migrated: needsMigration,
      preRestoreFile: basename(preRestoreFile)
    }
  } finally {
    restoring = false
    await rm(workDir, { recursive: true, force: true })
  }
}

async function listBackupDir() {
  return readdir(BACKUPS_DIR).catch(() => [] as string[])
}

/**
 * Takes today's automatic backup (`data/backups/auto-<date>.zip`) unless one exists, then prunes old ones by the
 * retention rule. Called on a timer by the maintenance plugin; returns the new file name, or null if nothing was due.
 */
export async function runDailyBackupIfDue(now = new Date()) {
  if (restoring || autoBackupRunning) return null
  if (!isDailyBackupDue(await listBackupDir(), now)) return null

  autoBackupRunning = true
  try {
    const { dir, zipPath } = await createBackupFile()
    try {
      await mkdir(BACKUPS_DIR, { recursive: true })
      const name = `${AUTO_PREFIX}${backupTimestamp(now)}.zip`
      await moveFile(zipPath, join(BACKUPS_DIR, name))
      const expired = selectAutoBackupsToDelete(await listBackupDir())
      await Promise.all(expired.map(old => unlink(join(BACKUPS_DIR, old)).catch(() => {})))
      return name
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  } finally {
    autoBackupRunning = false
  }
}

/** Keeps this many on-demand snapshots (`manual-*`); older ones are deleted when a new one is taken. */
const KEEP_MANUAL = 10

/** On-demand snapshot (e.g. asked by an agent before a risky change) saved to data/backups as `manual-<date>.zip`. */
export async function createManualBackup(now = new Date()) {
  if (restoring) throw new Error('A restore is in progress')
  const { dir, zipPath } = await createBackupFile()
  try {
    await mkdir(BACKUPS_DIR, { recursive: true })
    const name = `manual-${backupTimestamp(now)}.zip`
    await moveFile(zipPath, join(BACKUPS_DIR, name))
    const manual = (await listBackupDir()).filter(n => n.startsWith('manual-') && parseBackupName(n)).sort().reverse()
    await Promise.all(manual.slice(KEEP_MANUAL).map(old => unlink(join(BACKUPS_DIR, old)).catch(() => {})))
    const { size } = await stat(join(BACKUPS_DIR, name))
    return { name, kind: 'manual' as const, createdAt: now, size }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** Backups the app wrote to data/backups (automatic, pre-restore and pre-migration), newest first. */
export async function listStoredBackups() {
  const names = await listBackupDir()
  const backups = await Promise.all(names.map(async (name) => {
    const parsed = parseBackupName(name)
    if (!parsed) return null
    const { size } = await stat(join(BACKUPS_DIR, name))
    return { name, kind: parsed.kind, createdAt: parsed.createdAt, size }
  }))
  return backups
    .filter(b => b !== null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/** Absolute path of a stored backup, or null for any name the app didn't write (so it can't be used to read other files). */
export function storedBackupPath(name: string) {
  return parseBackupName(name) ? join(BACKUPS_DIR, name) : null
}
