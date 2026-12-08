import { runDailyBackupIfDue } from '../services/backup'
import { purgeExpiredTrash } from '../services/trash'

const FIRST_RUN_MS = 60 * 1000
const INTERVAL_MS = 60 * 60 * 1000

declare global {

  var __clickLocalMaintenance: ReturnType<typeof setInterval> | undefined
}

async function runMaintenance() {
  try {
    const backup = await runDailyBackupIfDue()
    if (backup) console.info(`[clicklocal] backup automático salvo em data/backups/${backup}`)
  } catch (error) {
    console.error('[clicklocal] falha no backup automático:', error)
  }
  try {
    const { deleted } = await purgeExpiredTrash()
    if (deleted) console.info(`[clicklocal] ${deleted} item(ns) expirado(s) removido(s) da lixeira`)
  } catch (error) {
    console.error('[clicklocal] falha ao limpar a lixeira:', error)
  }
}

/**
 * Hourly housekeeping with no external cron: takes the daily automatic backup when it's due and purges trash items past
 * their 30 days. Set CLICKLOCAL_AUTO_BACKUP=off to turn the timer off (e.g. in tests or a throwaway instance).
 */
export default defineNitroPlugin(() => {
  if (process.env.CLICKLOCAL_AUTO_BACKUP === 'off') return
  // Kept on globalThis so dev HMR doesn't stack a second timer on every reload.
  if (globalThis.__clickLocalMaintenance) clearInterval(globalThis.__clickLocalMaintenance)
  setTimeout(runMaintenance, FIRST_RUN_MS).unref?.()
  globalThis.__clickLocalMaintenance = setInterval(runMaintenance, INTERVAL_MS)
  globalThis.__clickLocalMaintenance.unref?.()
})
