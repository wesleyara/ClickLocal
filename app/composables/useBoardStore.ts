import type { CardPriority, ColumnCategory } from '#shared/utils/workflow'

export interface BoardTag {
  id: number
  boardId: number
  name: string
  color: string
}

export interface AdoWorkItemSummary {
  cardId: number
  adoId: number
  rev: number
  project: string
  type: string
  state: string
  stateCategory: string
  descriptionHtml: string | null
  url: string
  parentAdoId: number | null
  parentTitle: string | null
  parentType: string | null
  archivedBySync: boolean
  syncedAt: string
}

export interface BoardCard {
  id: number
  columnId: number
  title: string
  description: string | null
  position: number
  dueDate: string | null
  priority: CardPriority | null
  archived: boolean
  /** Ids of the cards still blocking this one (not done, not archived). */
  blockedBy: number[]
  subtaskCount: number
  subtaskDoneCount: number
  childCount: number
  childrenByColumn: { columnId: number, name: string, color: string | null, count: number }[]
  tags: BoardTag[]
  hasRunningTimer: boolean
  runningTimerStartedAt: string | null
  /** Earliest timer running on a subtask (any depth), or null. */
  childRunningTimerStartedAt: string | null
  ado: AdoWorkItemSummary | null
}

export interface BoardColumnWithCards {
  id: number
  boardId: number
  name: string
  color: string
  position: number
  adoStateCategory: string | null
  category: ColumnCategory
  wipLimit: number | null
  cards: BoardCard[]
}

interface BoardInfo {
  id: number
  name: string
  description: string | null
}

export const useBoardStore = defineStore('board', {
  state: () => ({
    board: null as BoardInfo | null,
    columns: [] as BoardColumnWithCards[],
    loading: false,
    /** Cards touched by a remote change, so the UI can animate them for a moment. */
    highlights: {} as Record<number, 'new' | 'changed'>
  }),

  actions: {
    async loadBoard(id: number, options: { highlight?: boolean } = {}) {
      this.loading = true
      try {
        const result = await $fetch<{ board: BoardInfo, columns: BoardColumnWithCards[] }>(`/api/boards/${id}/full`)
        if (this.board?.id === id) {
          this.mergeBoard(result, options.highlight ?? false)
        } else {
          this.board = result.board
          this.columns = result.columns
        }
      } finally {
        this.loading = false
      }
    },

    /** Merge by id (keeping object identity) so open drags/editors aren't reset by a refetch. */
    mergeBoard(result: { board: BoardInfo, columns: BoardColumnWithCards[] }, highlight: boolean) {
      Object.assign(this.board!, result.board)

      const oldCards = new Map<number, BoardCard>()
      const oldColumns = new Map<number, BoardColumnWithCards>()
      for (const column of this.columns) {
        oldColumns.set(column.id, column)
        for (const card of column.cards) oldCards.set(card.id, card)
      }

      const mark = (id: number, kind: 'new' | 'changed') => {
        if (highlight) this.flash(id, kind)
      }

      this.columns = result.columns.map((incoming) => {
        const { cards: incomingCards, ...columnFields } = incoming
        const column = oldColumns.get(incoming.id) ?? { ...columnFields, cards: [] as BoardCard[] }
        Object.assign(column, columnFields)

        column.cards = incomingCards.map((card) => {
          const existing = oldCards.get(card.id)
          if (!existing) {
            mark(card.id, 'new')
            return card
          }
          const changed = (Object.keys(card) as (keyof BoardCard)[])
            .some(key => JSON.stringify(existing[key]) !== JSON.stringify(card[key]))
          if (changed) {
            Object.assign(existing, card)
            mark(card.id, 'changed')
          }
          return existing
        })
        return column
      })
    },

    /** Refetch only the given cards (and their top-level parents) and patch them in place. */
    async patchCards(ids: number[], options: { highlight?: boolean } = {}) {
      if (!this.board || ids.length === 0) return
      // Only one timer runs at a time: starting one may have stopped a timer shown on another card.
      const withTimer = this.columns.flatMap(c => c.cards)
        .filter(c => c.hasRunningTimer || c.childRunningTimerStartedAt)
        .map(c => c.id)
      ids = [...new Set([...ids, ...withTimer])]
      const result = await $fetch<{ cards: BoardCard[], removed: number[] }>(`/api/boards/${this.board.id}/cards`, {
        query: { ids: ids.join(',') }
      })
      const removed = new Set(result.removed)
      for (const column of this.columns) {
        if (column.cards.some(c => removed.has(c.id))) column.cards = column.cards.filter(c => !removed.has(c.id))
      }

      const highlight = options.highlight ?? false
      for (const incoming of result.cards) {
        const from = this.columns.find(c => c.cards.some(card => card.id === incoming.id))
        const existing = from?.cards.find(c => c.id === incoming.id)
        const target = this.columns.find(c => c.id === incoming.columnId)
        if (!target) continue

        const changed = !existing || (Object.keys(incoming) as (keyof BoardCard)[])
          .some(key => JSON.stringify(existing[key]) !== JSON.stringify(incoming[key]))
        if (!changed) continue

        const card = existing ? Object.assign(existing, incoming) : incoming
        if (from !== target || existing?.position !== incoming.position || !existing) {
          if (from) from.cards = from.cards.filter(c => c.id !== card.id)
          const cards = target.cards.filter(c => c.id !== card.id)
          const index = cards.findIndex(c => c.position > card.position)
          cards.splice(index === -1 ? cards.length : index, 0, card)
          target.cards = cards
        }
        if (highlight) this.flash(card.id, existing ? 'changed' : 'new')
      }
    },

    flash(id: number, kind: 'new' | 'changed') {
      this.highlights[id] = kind
      setTimeout(() => {
        const { [id]: _done, ...rest } = this.highlights
        this.highlights = rest
      }, 1800)
    },

    async updateBoard(input: { name?: string, description?: string | null }) {
      if (!this.board) return
      await $fetch(`/api/boards/${this.board.id}`, { method: 'PATCH', body: input })
      Object.assign(this.board, input)
    },

    async createColumn(name: string) {
      if (!this.board) return
      const column = await $fetch<BoardColumnWithCards>(`/api/boards/${this.board.id}/columns`, {
        method: 'POST',
        body: { name }
      })
      this.columns.push({ ...column, cards: [] })
    },

    async updateColumn(id: number, input: { name?: string, color?: string, adoStateCategory?: string | null, category?: ColumnCategory, wipLimit?: number | null }) {
      await $fetch(`/api/columns/${id}`, { method: 'PATCH', body: input })
      const column = this.columns.find(c => c.id === id)
      if (column) Object.assign(column, input)
    },

    async deleteColumn(id: number) {
      const result = await $fetch<{ trashItemId?: number }>(`/api/columns/${id}`, { method: 'DELETE' })
      this.columns = this.columns.filter(c => c.id !== id)
      return result.trashItemId
    },

    async createCard(columnId: number, title: string) {
      const card = await $fetch<Omit<BoardCard, 'subtaskCount' | 'subtaskDoneCount' | 'childCount' | 'childrenByColumn' | 'tags' | 'blockedBy' | 'hasRunningTimer' | 'runningTimerStartedAt' | 'childRunningTimerStartedAt' | 'ado'>>('/api/cards', {
        method: 'POST',
        body: { columnId, title }
      })
      const column = this.columns.find(c => c.id === columnId)
      if (column) column.cards.push({ ...card, subtaskCount: 0, subtaskDoneCount: 0, childCount: 0, childrenByColumn: [], tags: [], blockedBy: [], hasRunningTimer: false, runningTimerStartedAt: null, childRunningTimerStartedAt: null, ado: null })
      return card
    },

    async syncAdo() {
      const result = await $fetch<{ created: number, updated: number, moved: number, archived: number, unarchived: number }>(
        '/api/integrations/azure-devops/sync',
        { method: 'POST' }
      )
      if (this.board) await this.loadBoard(this.board.id)
      return result
    },

    async deleteCard(id: number) {
      const result = await $fetch<{ trashItemId?: number }>(`/api/cards/${id}`, { method: 'DELETE' })
      for (const column of this.columns) {
        column.cards = column.cards.filter(c => c.id !== id)
      }
      return result.trashItemId
    },

    /**
     * Recompute positions from the current in-memory (post-drag) order and persist them — only for
     * `columnIds` when given (the columns a drag touched), the whole board otherwise.
     */
    async persistCardOrder(columnIds?: number[]) {
      const scope = columnIds ? this.columns.filter(c => columnIds.includes(c.id)) : this.columns
      const updates = scope.flatMap(column =>
        column.cards.map((card, index) => {
          card.columnId = column.id
          card.position = (index + 1) * 1000
          return { id: card.id, columnId: column.id, position: card.position }
        })
      )
      if (updates.length === 0) return { failures: [] }

      const result = await $fetch<{ failures: { cardId: number, reason: string }[] }>('/api/cards/reorder', {
        method: 'PATCH',
        body: updates
      })
      if (result.failures.length > 0 && this.board) {
        await this.loadBoard(this.board.id)
      }
      return result
    },

    /** Move one card to the end of another column (status change outside of drag and drop). */
    async moveCard(cardId: number, columnId: number) {
      const target = this.columns.find(c => c.id === columnId)
      const position = Math.max(0, ...(target?.cards.map(c => c.position) ?? [])) + 1000
      const result = await $fetch<{ failures: { cardId: number, reason: string }[], warnings?: { cardId: number, message: string }[] }>('/api/cards/reorder', {
        method: 'PATCH',
        body: [{ id: cardId, columnId, position }]
      })
      if (this.board) await this.loadBoard(this.board.id)
      return result
    },

    /** Move several cards to the end of one column in a single request (list view bulk action). */
    async moveCards(cardIds: number[], columnId: number) {
      const target = this.columns.find(c => c.id === columnId)
      let position = Math.max(0, ...(target?.cards.map(c => c.position) ?? []))
      const body = cardIds.map(id => ({ id, columnId, position: (position += 1000) }))
      if (body.length === 0) return { failures: [], warnings: [] }
      const result = await $fetch<{ failures: { cardId: number, reason: string }[], warnings?: { cardId: number, message: string }[] }>('/api/cards/reorder', {
        method: 'PATCH',
        body
      })
      if (this.board) await this.loadBoard(this.board.id)
      return result
    },

    /** PATCH plain card fields and apply them to the board copy without a refetch. */
    async updateCardFields(cardId: number, patch: { priority?: CardPriority | null, dueDate?: string | null, archived?: boolean }) {
      await $fetch(`/api/cards/${cardId}`, { method: 'PATCH', body: patch })
      for (const column of this.columns) {
        const card = column.cards.find(c => c.id === cardId)
        if (!card) continue
        Object.assign(card, patch)
        if (patch.archived) column.cards = column.cards.filter(c => c.id !== cardId)
        return
      }
    },

    async addCardTag(cardId: number, tag: BoardTag) {
      const card = this.columns.flatMap(c => c.cards).find(c => c.id === cardId)
      if (card?.tags.some(t => t.id === tag.id)) return
      await $fetch(`/api/cards/${cardId}/tags`, { method: 'POST', body: { tagId: tag.id } })
      card?.tags.push(tag)
    },

    async removeCardTag(cardId: number, tagId: number) {
      await $fetch(`/api/cards/${cardId}/tags/${tagId}`, { method: 'DELETE' })
      const card = this.columns.flatMap(c => c.cards).find(c => c.id === cardId)
      if (card) card.tags = card.tags.filter(t => t.id !== tagId)
    },

    async persistColumnOrder() {
      const updates = this.columns.map((column, index) => {
        column.position = (index + 1) * 1000
        return { id: column.id, position: column.position }
      })
      if (!this.board || updates.length === 0) return
      await $fetch(`/api/boards/${this.board.id}/columns/reorder`, { method: 'PATCH', body: updates })
    }
  }
})
