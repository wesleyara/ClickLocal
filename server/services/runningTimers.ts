import { cardRepository } from '../repositories/cardRepository'
import { timeEntryRepository } from '../repositories/timeEntryRepository'

/**
 * For every card with a timer running somewhere below it (any depth), the earliest start of those
 * timers. A parent card shows it so the work on its subtasks is visible from the board and the list.
 */
export async function runningTimersBelow(): Promise<Map<number, Date>> {
  const below = new Map<number, Date>()
  const running = await timeEntryRepository.findRunning()
  if (running.length === 0) return below

  const parentOf = new Map((await cardRepository.findHierarchy()).map(c => [c.id, c.parentId]))
  for (const entry of running) {
    const seen = new Set<number>([entry.cardId])
    let parentId = parentOf.get(entry.cardId) ?? null
    while (parentId !== null && !seen.has(parentId)) {
      seen.add(parentId)
      const current = below.get(parentId)
      if (!current || entry.startedAt < current) below.set(parentId, entry.startedAt)
      parentId = parentOf.get(parentId) ?? null
    }
  }
  return below
}
