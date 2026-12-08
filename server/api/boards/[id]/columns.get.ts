import { db } from '../../../utils/db'
import { requireIdParam } from '../../../utils/params'

/** Just the columns (no cards): cheap enough for agents and the MCP guard to call often. */
export default defineEventHandler(async (event) => {
  const boardId = requireIdParam(event)
  const columns = await db.boardColumn.findMany({
    where: { boardId },
    orderBy: { position: 'asc' },
    include: { _count: { select: { cards: { where: { archived: false, parentId: null } } } } }
  })
  return columns.map(({ _count, ...column }) => ({ ...column, cardCount: _count.cards }))
})
