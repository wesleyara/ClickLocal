import { describe, expect, it } from 'vitest'
import { dueStatus, fromDateInput, toDateInput } from './dueDate'
import { cardIdFromChange } from '../composables/useBoardRealtime'

const now = new Date(2026, 11, 8, 15, 30)
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString()

describe('dueStatus', () => {
  it('classifies overdue, today and tomorrow by local calendar day', () => {
    expect(dueStatus(at(7, 23), false, now)).toBe('overdue')
    expect(dueStatus(at(8, 0), false, now)).toBe('today')
    expect(dueStatus(at(8, 23), false, now)).toBe('today')
    expect(dueStatus(at(9), false, now)).toBe('tomorrow')
    expect(dueStatus(at(10), false, now)).toBeNull()
  })

  it('ignores missing dates and done cards', () => {
    expect(dueStatus(null, false, now)).toBeNull()
    expect(dueStatus(at(1), true, now)).toBeNull()
  })
})

describe('date input round trip', () => {
  it('keeps the same calendar day', () => {
    expect(toDateInput(fromDateInput('2026-12-31'))).toBe('2026-12-31')
    expect(toDateInput(fromDateInput('2027-01-01'))).toBe('2027-01-01')
  })

  it('treats empty values as no date', () => {
    expect(fromDateInput('')).toBeNull()
    expect(toDateInput(null)).toBe('')
  })
})

describe('cardIdFromChange', () => {
  it('extracts the card id from card paths', () => {
    expect(cardIdFromChange({ path: '/api/cards/12' })).toBe(12)
    expect(cardIdFromChange({ path: '/api/cards/12/tags' })).toBe(12)
    expect(cardIdFromChange({ path: '/api/cards/12/children' })).toBe(12)
  })

  it('returns null for changes that need a full refetch', () => {
    expect(cardIdFromChange({ path: '/api/cards' })).toBeNull()
    expect(cardIdFromChange({ path: '/api/cards/reorder' })).toBeNull()
    expect(cardIdFromChange({ path: '/api/columns/3' })).toBeNull()
    expect(cardIdFromChange({ path: '/api/time-entries/9' })).toBeNull()
    expect(cardIdFromChange({})).toBeNull()
  })
})
