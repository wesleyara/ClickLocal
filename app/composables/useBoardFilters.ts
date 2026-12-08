import type { LocationQuery } from 'vue-router'
import type { BoardCard } from '~/composables/useBoardStore'
import { isCardPriority, type CardPriority } from '#shared/utils/workflow'
import { dueStatus } from '~/utils/dueDate'

export const DUE_FILTERS = ['overdue', 'today', 'week', 'none'] as const
export type DueFilter = typeof DUE_FILTERS[number]

export const DUE_FILTER_LABELS: Record<DueFilter, string> = {
  overdue: 'Vencidos',
  today: 'Vencem hoje',
  week: 'Próximos 7 dias',
  none: 'Sem prazo'
}

export interface BoardFilterState {
  q: string
  priorities: CardPriority[]
  tagIds: number[]
  due: DueFilter | null
  blocked: boolean
}

export function emptyBoardFilters(): BoardFilterState {
  return { q: '', priorities: [], tagIds: [], due: null, blocked: false }
}

function one(value: LocationQuery[string] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? ''
}

/** URL query → filters (`?q=&p=high,urgent&t=3,4&due=overdue&blocked=1`); unknown values are dropped. */
export function filtersFromQuery(query: LocationQuery): BoardFilterState {
  const list = (key: string) => one(query[key]).split(',').map(s => s.trim()).filter(Boolean)
  const due = one(query.due)
  return {
    q: one(query.q),
    priorities: list('p').filter(isCardPriority),
    tagIds: list('t').map(Number).filter(n => Number.isSafeInteger(n) && n > 0),
    due: (DUE_FILTERS as readonly string[]).includes(due) ? due as DueFilter : null,
    blocked: one(query.blocked) === '1'
  }
}

/** Filters → URL query keys (empty ones left out, so a clean board has a clean URL). */
export function filtersToQuery(filters: BoardFilterState): Record<string, string> {
  const query: Record<string, string> = {}
  if (filters.q.trim()) query.q = filters.q.trim()
  if (filters.priorities.length) query.p = filters.priorities.join(',')
  if (filters.tagIds.length) query.t = filters.tagIds.join(',')
  if (filters.due) query.due = filters.due
  if (filters.blocked) query.blocked = '1'
  return query
}

export const FILTER_QUERY_KEYS = ['q', 'p', 't', 'due', 'blocked']

export function activeFilterCount(filters: BoardFilterState) {
  return (filters.q.trim() ? 1 : 0) + filters.priorities.length + filters.tagIds.length + (filters.due ? 1 : 0) + (filters.blocked ? 1 : 0)
}

function matchesDue(card: BoardCard, due: DueFilter, done: boolean, now: Date) {
  if (due === 'none') return !card.dueDate
  if (!card.dueDate) return false
  const status = dueStatus(card.dueDate, false, now)
  if (due === 'overdue') return status === 'overdue' && !done
  if (due === 'today') return status === 'today'
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = new Date(card.dueDate).getTime()
  return day >= today && day < today + 7 * 86400000
}

/**
 * Filter groups combine with AND; values inside a group (priorities, tags) with OR.
 * The text matches the title, the description or the id (`#12` / `12`).
 */
export function cardMatchesFilters(card: BoardCard, filters: BoardFilterState, isDone: (card: BoardCard) => boolean, now = new Date()) {
  const text = filters.q.trim().toLowerCase()
  if (text) {
    const id = /^#?(\d+)$/.exec(text)
    const hit = (id && card.id === Number(id[1]))
      || card.title.toLowerCase().includes(text)
      || (card.description?.toLowerCase().includes(text) ?? false)
    if (!hit) return false
  }
  if (filters.priorities.length && (!card.priority || !filters.priorities.includes(card.priority))) return false
  if (filters.tagIds.length && !card.tags.some(t => filters.tagIds.includes(t.id))) return false
  if (filters.blocked && card.blockedBy.length === 0) return false
  if (filters.due && !matchesDue(card, filters.due, isDone(card), now)) return false
  return true
}
