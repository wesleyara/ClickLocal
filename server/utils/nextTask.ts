import { priorityRank } from '../../shared/utils/workflow'

export interface NextTaskCandidate {
  id: number
  priority: string | null
  dueDate: Date | null
  columnPosition: number
  position: number
  blockedBy: number[]
}

/** Unblocked candidates, best first: priority, then earliest due date, then board order (column, then position). */
export function pickNextTasks<T extends NextTaskCandidate>(cards: T[]): T[] {
  return cards
    .filter(c => c.blockedBy.length === 0)
    .sort((a, b) =>
      priorityRank(b.priority) - priorityRank(a.priority)
      || (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity)
      || a.columnPosition - b.columnPosition
      || a.position - b.position
      || a.id - b.id)
}
