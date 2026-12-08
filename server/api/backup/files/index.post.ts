import { createManualBackup } from '../../../services/backup'

/** Takes an on-demand snapshot into data/backups (kept: the 10 most recent). */
export default defineEventHandler(() => createManualBackup())
