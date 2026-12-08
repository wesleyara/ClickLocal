import { TrashItemNotFoundError, deleteTrashItem } from '../../services/trash'
import { requireIdParam } from '../../utils/params'

export default defineEventHandler(async (event) => {
  const id = requireIdParam(event)
  try {
    return await deleteTrashItem(id)
  } catch (error) {
    if (error instanceof TrashItemNotFoundError) {
      throw createError({ statusCode: 404, statusMessage: 'Item não encontrado na lixeira' })
    }
    throw error
  }
})
