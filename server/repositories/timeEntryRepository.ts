import type { Prisma } from '@prisma/client'
import type { DbClient } from '../utils/db'
import { db } from '../utils/db'
import { currentActor } from '../utils/actor'

export const timeEntryRepository = {
  findByCardId(cardId: number) {
    return db.timeEntry.findMany({ where: { cardId }, orderBy: { startedAt: 'desc' } })
  },

  findByCardIds(cardIds: number[]) {
    return db.timeEntry.findMany({ where: { cardId: { in: cardIds } }, select: { startedAt: true, endedAt: true, durationMs: true } })
  },

  findById(id: number) {
    return db.timeEntry.findUnique({ where: { id } })
  },

  findRunning(client: DbClient = db) {
    return client.timeEntry.findMany({
      where: { endedAt: null },
      orderBy: { startedAt: 'desc' },
      include: {
        card: {
          select: { id: true, title: true, column: { select: { board: { select: { id: true, name: true } } } } }
        }
      }
    })
  },

  create(data: Prisma.TimeEntryCreateInput, client: DbClient = db) {
    return client.timeEntry.create({ data: { actor: currentActor(), ...data } })
  },

  update(id: number, data: Prisma.TimeEntryUpdateInput, client: DbClient = db) {
    return client.timeEntry.update({ where: { id }, data })
  },

  delete(id: number) {
    return db.timeEntry.delete({ where: { id } })
  }
}
