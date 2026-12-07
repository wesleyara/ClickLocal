import { describe, expect, it } from 'vitest'
import { descendantIds, rootCard } from './cardTree'

const cards = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 2 },
  { id: 4, parentId: null }
]

describe('descendantIds', () => {
  it('returns children at any depth, without the card itself', () => {
    expect(descendantIds(cards, 1)).toEqual([2, 3])
    expect(descendantIds(cards, 4)).toEqual([])
  })
})

describe('rootCard', () => {
  it('walks up to the main task', () => {
    const byId = new Map(cards.map(c => [c.id, c]))
    expect(rootCard(byId, 3)?.id).toBe(1)
    expect(rootCard(byId, 4)?.id).toBe(4)
  })
})
