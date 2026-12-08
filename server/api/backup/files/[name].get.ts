import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { storedBackupPath } from '../../../services/backup'

/** Downloads one file from data/backups. Only names the app itself writes are accepted, so no other path can be read. */
export default defineEventHandler(async (event) => {
  const name = getRouterParam(event, 'name') ?? ''
  const path = storedBackupPath(name)
  const info = path ? await stat(path).catch(() => null) : null
  if (!path || !info?.isFile()) {
    throw createError({ statusCode: 404, statusMessage: 'Backup não encontrado' })
  }

  setHeader(event, 'Content-Type', name.endsWith('.zip') ? 'application/zip' : 'application/octet-stream')
  setHeader(event, 'Content-Length', info.size)
  setHeader(event, 'Content-Disposition', `attachment; filename="${name}"`)
  setHeader(event, 'Cache-Control', 'no-store')
  return sendStream(event, createReadStream(path))
})
