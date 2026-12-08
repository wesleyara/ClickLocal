import { describe, expect, it } from 'vitest'
import { TrashRestoreError, buildRestorePlan, isExpired, orderParentsFirst, type RestoreContext, type TrashSnapshot } from './trash'

const at = '2026-12-01T10:00:00.000Z'

function card(id: number, columnId: number, parentId: number | null = null) {
  return { id, columnId, parentId, title: `card ${id}`, description: null, position: id * 1000, dueDate: null, priority: null, archived: false, createdAt: at, updatedAt: at }
}

function snapshot(partial: Partial<TrashSnapshot>): TrashSnapshot {
  return {
    version: 1,
    board: null,
    tags: [],
    columns: [],
    cards: [],
    subtasks: [],
    cardTags: [],
    timeEntries: [],
    activity: [],
    comments: [],
    attachments: [],
    adoWorkItems: [],
    ...partial
  }
}

function context(partial: Partial<RestoreContext> = {}): RestoreContext {
  return {
    existingBoardIds: new Set([1]),
    existingColumnIds: new Set([10]),
    existingCardIds: new Set(),
    existingTagIds: new Set(),
    existingAdoIds: new Set(),
    fallbackColumnId: 10,
    ...partial
  }
}

describe('orderParentsFirst', () => {
  it('puts every parent before its children, whatever the input order', () => {
    const ordered = orderParentsFirst([card(3, 10, 2), card(2, 10, 1), card(1, 10)])
    expect(ordered.map(c => c.id)).toEqual([1, 2, 3])
  })

  it('treats a parent outside the list as already there', () => {
    expect(orderParentsFirst([card(5, 10, 99)]).map(c => c.id)).toEqual([5])
  })
})

describe('buildRestorePlan', () => {
  it('restores a card tree into its original column, keeping parents first', () => {
    const plan = buildRestorePlan(snapshot({ cards: [card(2, 10, 1), card(1, 10)] }), context())
    expect(plan.cards.map(c => [c.id, c.columnId, c.parentId])).toEqual([[1, 10, null], [2, 10, 1]])
  })

  it('makes a card top-level when its parent no longer exists', () => {
    const plan = buildRestorePlan(snapshot({ cards: [card(2, 10, 1)] }), context())
    expect(plan.cards[0]!.parentId).toBeNull()
  })

  it('keeps the parent link when the parent still exists', () => {
    const plan = buildRestorePlan(snapshot({ cards: [card(2, 10, 1)] }), context({ existingCardIds: new Set([1]) }))
    expect(plan.cards[0]!.parentId).toBe(1)
  })

  it('moves a card whose column is gone to the fallback column', () => {
    const plan = buildRestorePlan(snapshot({ cards: [card(1, 77)] }), context())
    expect(plan.cards[0]!.columnId).toBe(10)
  })

  it('refuses a card whose column and board are both gone', () => {
    expect(() => buildRestorePlan(snapshot({ cards: [card(1, 77)] }), context({ fallbackColumnId: null })))
      .toThrow(TrashRestoreError)
  })

  it('refuses a column whose board is gone', () => {
    const column = { id: 20, boardId: 2, name: 'Doing', color: '#000000', position: 1000, adoStateCategory: null, category: 'todo', wipLimit: null, createdAt: at, updatedAt: at }
    expect(() => buildRestorePlan(snapshot({ columns: [column] }), context())).toThrow(/Restaure o board primeiro/)
  })

  it('keeps cards inside a restored column even though the column does not exist yet', () => {
    const column = { id: 20, boardId: 1, name: 'Doing', color: '#000000', position: 1000, adoStateCategory: null, category: 'todo', wipLimit: null, createdAt: at, updatedAt: at }
    const plan = buildRestorePlan(snapshot({ columns: [column], cards: [card(1, 20)] }), context({ fallbackColumnId: null }))
    expect(plan.cards[0]!.columnId).toBe(20)
  })

  it('refuses when a row with the same id exists again', () => {
    expect(() => buildRestorePlan(snapshot({ cards: [card(1, 10)] }), context({ existingCardIds: new Set([1]) })))
      .toThrow(TrashRestoreError)
  })

  it('drops links to tags that were deleted meanwhile, keeping the board\'s own tags', () => {
    const plan = buildRestorePlan(
      snapshot({
        tags: [{ id: 5, boardId: 1, name: 'mcp', color: '#111111', createdAt: at }],
        cards: [card(1, 10)],
        cardTags: [{ cardId: 1, tagId: 5 }, { cardId: 1, tagId: 6 }, { cardId: 1, tagId: 7 }]
      }),
      context({ existingTagIds: new Set([7]) })
    )
    expect(plan.cardTags.map(l => l.tagId)).toEqual([5, 7])
  })

  it('drops an Azure DevOps link whose work item is now mirrored by another card', () => {
    const ado = (cardId: number, adoId: number) => ({
      cardId, adoId, rev: 1, project: 'P', type: 'Task', state: 'New', stateCategory: 'Proposed', descriptionHtml: null,
      url: '', parentAdoId: null, parentTitle: null, parentType: null, archivedBySync: false, syncedAt: at
    })
    const plan = buildRestorePlan(
      snapshot({ cards: [card(1, 10), card(2, 10)], adoWorkItems: [ado(1, 100), ado(2, 200)] }),
      context({ existingAdoIds: new Set([100]) })
    )
    expect(plan.adoWorkItems.map(w => w.adoId)).toEqual([200])
  })
})

describe('buildRestorePlan dependencies', () => {
  it('keeps a link only when the card on its other end exists', () => {
    const link = (cardId: number, blockerId: number) => ({ cardId, blockerId, createdAt: at })
    const plan = buildRestorePlan(
      snapshot({ cards: [card(1, 10), card(2, 10)], dependencies: [link(1, 2), link(1, 50), link(60, 1), link(2, 70)] }),
      context({ existingCardIds: new Set([50, 60]) })
    )
    expect(plan.dependencies).toEqual([link(1, 2), link(1, 50), link(60, 1)])
  })

  it('accepts snapshots from before dependencies existed', () => {
    expect(buildRestorePlan(snapshot({ cards: [card(1, 10)] }), context()).dependencies).toEqual([])
  })
})

describe('isExpired', () => {
  it('expires an item 30 days after it was deleted', () => {
    const deletedAt = new Date('2026-11-01T00:00:00.000Z')
    expect(isExpired(deletedAt, new Date('2026-11-30T23:59:59.000Z'))).toBe(false)
    expect(isExpired(deletedAt, new Date('2026-12-01T00:00:00.000Z'))).toBe(true)
  })
})
