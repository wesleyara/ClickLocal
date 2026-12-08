import { describe, expect, it } from 'vitest'
import type { BoardCard } from './useBoardStore'
import { activeFilterCount, cardMatchesFilters, emptyBoardFilters, filtersFromQuery, filtersToQuery } from './useBoardFilters'

const now = new Date(2026, 11, 8, 15)
const day = (d: number) => new Date(2026, 11, d, 12).toISOString()

function card(overrides: Partial<BoardCard>): BoardCard {
  return {
    id: 1,
    columnId: 1,
    title: 'Card',
    description: null,
    position: 1000,
    dueDate: null,
    priority: null,
    archived: false,
    blockedBy: [],
    subtaskCount: 0,
    subtaskDoneCount: 0,
    childCount: 0,
    childrenByColumn: [],
    tags: [],
    hasRunningTimer: false,
    runningTimerStartedAt: null,
    childRunningTimerStartedAt: null,
    ado: null,
    ...overrides
  }
}

const notDone = () => false
const match = (c: BoardCard, f: Partial<ReturnType<typeof emptyBoardFilters>>, done = notDone) =>
  cardMatchesFilters(c, { ...emptyBoardFilters(), ...f }, done, now)

describe('cardMatchesFilters', () => {
  it('matches text on title, description and id', () => {
    const c = card({ id: 42, title: 'Login', description: 'corrigir o persistCardOrder' })
    expect(match(c, { q: 'login' })).toBe(true)
    expect(match(c, { q: 'persistcard' })).toBe(true)
    expect(match(c, { q: '#42' })).toBe(true)
    expect(match(c, { q: '43' })).toBe(false)
  })

  it('ORs values inside a group and ANDs groups', () => {
    const c = card({ priority: 'high', tags: [{ id: 3, boardId: 1, name: 'ux', color: '#000' }] })
    expect(match(c, { priorities: ['urgent', 'high'] })).toBe(true)
    expect(match(c, { priorities: ['urgent'] })).toBe(false)
    expect(match(c, { priorities: ['high'], tagIds: [3, 9] })).toBe(true)
    expect(match(c, { priorities: ['high'], tagIds: [9] })).toBe(false)
  })

  it('filters by due date and blocked state', () => {
    expect(match(card({ dueDate: day(7) }), { due: 'overdue' })).toBe(true)
    expect(match(card({ dueDate: day(7) }), { due: 'overdue' }, () => true)).toBe(false)
    expect(match(card({ dueDate: day(8) }), { due: 'today' })).toBe(true)
    expect(match(card({ dueDate: day(14) }), { due: 'week' })).toBe(true)
    expect(match(card({ dueDate: day(15) }), { due: 'week' })).toBe(false)
    expect(match(card({}), { due: 'none' })).toBe(true)
    expect(match(card({ blockedBy: [2] }), { blocked: true })).toBe(true)
    expect(match(card({}), { blocked: true })).toBe(false)
  })
})

describe('filters ↔ URL query', () => {
  it('round trips and drops invalid values', () => {
    const filters = { q: 'api', priorities: ['high' as const], tagIds: [3, 4], due: 'week' as const, blocked: true }
    expect(filtersFromQuery(filtersToQuery(filters))).toEqual(filters)
    expect(filtersFromQuery({ p: 'high,bogus', t: '3,x,-1', due: 'later' })).toEqual({ ...emptyBoardFilters(), priorities: ['high'], tagIds: [3] })
    expect(filtersToQuery(emptyBoardFilters())).toEqual({})
  })

  it('counts active filters', () => {
    expect(activeFilterCount({ q: ' x ', priorities: ['low', 'high'], tagIds: [1], due: null, blocked: true })).toBe(5)
  })
})
