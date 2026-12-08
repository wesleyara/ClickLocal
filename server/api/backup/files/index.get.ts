import { listStoredBackups } from '../../../services/backup'

export default defineEventHandler(() => listStoredBackups())
