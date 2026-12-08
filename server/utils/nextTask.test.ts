import { describe, expect, it } from 'vitest'
import { pickNextTasks, type NextTaskCandidate } from './nextTask'

function card(id: number, partial: Partial<NextTaskCandidate> = {}): NextTaskCandidate {
  return { id, priority: null, dueDate: null, columnPosition: 1000, position: id * 1000, blockedBy: [], ...partial }
}

describe('pickNextTasks', () => {
  it('skips blocked cards', () => {
    expect(pickNextTasks([card(1, { blockedBy: [9] }), card(2)]).map(c => c.id)).toEqual([2])
  })

  it('ranks by priority, then due date, then board order', () => {
    const ranked = pickNextTasks([
      card(1),
      card(2, { priority: 'low' }),
      card(3, { priority: 'urgent' }),
      card(4, { priority: 'low', dueDate: new Date('2026-12-10') }),
      card(5, { columnPosition: 500 })
    ])
    expect(ranked.map(c => c.id)).toEqual([3, 4, 2, 5, 1])
  })
})
