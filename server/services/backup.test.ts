import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDb } from '../test/testDb'

let t: Awaited<ReturnType<typeof createTestDb>>
let backup: typeof import('./backup')
let backups: string

beforeAll(async () => {
  t = await createTestDb()
  backup = await import('./backup')
  backups = join(t.dir, 'data', 'backups')
}, 60_000)
beforeEach(async () => {
  await rm(backups, { recursive: true, force: true })
  await mkdir(backups, { recursive: true })
})
afterAll(() => t.close())

const seed = (names: string[]) => Promise.all(names.map(name => writeFile(join(backups, name), 'x')))
const day = (n: number) => new Date(2026, 0, n, 12)

describe('backup retention', () => {
  it('keeps only the 10 newest manual snapshots and leaves other files alone', async () => {
    const { backupTimestamp } = await import('../utils/backup')
    const old = Array.from({ length: 11 }, (_, i) => `manual-${backupTimestamp(day(i + 1))}.zip`)
    await seed([...old, 'keep-me.txt'])

    const created = await backup.createManualBackup(day(20))

    const left = await readdir(backups)
    expect(left.filter(n => n.startsWith('manual-'))).toHaveLength(10)
    expect(left).toContain(created.name)
    expect(left).toContain('keep-me.txt')
    expect(left).not.toContain(old[0])
    expect(left).not.toContain(old[1])
  })

  it('takes one automatic backup per day and prunes the expired ones', async () => {
    const { AUTO_PREFIX, backupTimestamp } = await import('../utils/backup')
    const old = Array.from({ length: 60 }, (_, i) => `${AUTO_PREFIX}${backupTimestamp(day(i + 1))}.zip`)
    await seed(old)

    const name = await backup.runDailyBackupIfDue(day(61))
    expect(name).not.toBeNull()
    expect(await backup.runDailyBackupIfDue(day(61))).toBeNull()

    const left = await readdir(backups)
    expect(left).toContain(name)
    expect(left).not.toContain(old[0])
    // 7 days plus the newest of 4 older weeks
    expect(left).toHaveLength(11)
  })

  it('lists the stored backups newest first and refuses unknown names', async () => {
    const created = await backup.createManualBackup(day(5))
    await seed(['notes.txt'])

    expect((await backup.listStoredBackups()).map(b => b.name)).toEqual([created.name])
    expect(backup.storedBackupPath(created.name)).toBe(join(backups, created.name))
    expect(backup.storedBackupPath('../test.db')).toBeNull()
  })
})
