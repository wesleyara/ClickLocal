import type { Prisma } from '@prisma/client'
import { db } from '../utils/db'

export const boardRepository = {
  findMany() {
    return db.board.findMany({
      orderBy: { position: 'asc' },
      include: {
        _count: { select: { columns: true } },
        columns: { select: { _count: { select: { cards: true } } } }
      }
    })
  },

  findById(id: number) {
    return db.board.findUnique({ where: { id } })
  },

  findByIdWithColumnsAndCards(id: number) {
    return db.board.findUnique({
      where: { id },
      include: {
        columns: {
          orderBy: { position: 'asc' },
          include: {
            cards: {
              where: { archived: false, parentId: null },
              orderBy: { position: 'asc' },
              include: {
                subtasks: { select: { completed: true } },
                tags: { include: { tag: true } },
                timeEntries: { where: { endedAt: null }, select: { id: true, startedAt: true } },
                children: { where: { archived: false }, select: { columnId: true } },
                ado: true
              }
            }
          }
        }
      }
    })
  },

  findCardLineage(id: number) {
    return db.card.findUnique({ where: { id }, select: { id: true, parentId: true } })
  },

  /** Same shape as the cards in findByIdWithColumnsAndCards, for a handful of ids. */
  findBoardCardsByIds(boardId: number, ids: number[]) {
    if (ids.length === 0) return Promise.resolve([])
    return db.card.findMany({
      where: { id: { in: ids }, archived: false, parentId: null, column: { boardId } },
      include: {
        subtasks: { select: { completed: true } },
        tags: { include: { tag: true } },
        timeEntries: { where: { endedAt: null }, select: { id: true, startedAt: true } },
        children: { where: { archived: false }, select: { columnId: true } },
        ado: true
      }
    })
  },

  findColumnRefs(boardId: number) {
    return db.boardColumn.findMany({ where: { boardId }, select: { id: true, name: true, color: true, position: true } })
  },

  findByIdWithStructure(id: number) {
    return db.board.findUnique({
      where: { id },
      include: {
        columns: { orderBy: { position: 'asc' }, select: { name: true, color: true } },
        tags: { orderBy: { id: 'asc' }, select: { name: true, color: true } }
      }
    })
  },

  findArchivedCards(boardId: number) {
    return db.card.findMany({
      where: { archived: true, column: { boardId } },
      orderBy: { updatedAt: 'desc' },
      include: { column: { select: { name: true } } }
    })
  },

  findLastByPosition() {
    return db.board.findFirst({ orderBy: { position: 'desc' }, select: { position: true } })
  },

  create(data: Prisma.BoardCreateInput) {
    return db.board.create({ data })
  },

  update(id: number, data: Prisma.BoardUpdateInput) {
    return db.board.update({ where: { id }, data })
  },

  delete(id: number) {
    return db.board.delete({ where: { id } })
  }
}
