import { TrashItemNotFoundError, TrashRestoreError, restoreTrashItem } from '../../../services/trash'
import { requireIdParam } from '../../../utils/params'

export default defineEventHandler(async (event) => {
  const id = requireIdParam(event)
  try {
    return await restoreTrashItem(id)
  } catch (error) {
    if (error instanceof TrashItemNotFoundError) {
      throw createError({ statusCode: 404, statusMessage: 'Item não encontrado na lixeira' })
    }
    if (error instanceof TrashRestoreError) {
      throw createError({ statusCode: 409, statusMessage: error.message })
    }
    throw error
  }
})
