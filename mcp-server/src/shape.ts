import { apiFetch } from './http-client.js'

/** A card as it comes from /boards/:id/full or /search/cards. */
export interface ApiCard {
  id: number
  columnId: number
  title: string
  tags?: { id: number, name: string }[]
  [key: string]: unknown
}

export const SUMMARY_FIELDS = ['id', 'title', 'columnId', 'priority', 'dueDate', 'blockedBy', 'tags', 'childCount', 'hasRunningTimer'] as const

/** Default card shape for listings: what an agent needs to pick a card, with tags reduced to their names. */
export function summarizeCard(card: ApiCard) {
  const out: Record<string, unknown> = {}
  for (const key of SUMMARY_FIELDS) {
    const value = card[key]
    if (value === undefined || value === null || value === false || (Array.isArray(value) && value.length === 0) || value === 0) continue
    out[key] = key === 'tags' ? (value as { name: string }[]).map(t => t.name) : value
  }
  out.id = card.id
  out.title = card.title
  out.columnId = card.columnId
  return out
}

export function pickFields(card: ApiCard, fields: string[]) {
  const out: Record<string, unknown> = { id: card.id }
  for (const field of fields) if (field in card) out[field] = card[field]
  return out
}

export type CardMode = 'summary' | 'full'

/** fields wins over mode; summary drops empty values; full is the API object as is. */
export function shapeCard(card: ApiCard, mode: CardMode = 'summary', fields?: string[]) {
  if (fields?.length) return pickFields(card, fields)
  return mode === 'full' ? card : summarizeCard(card)
}

export function paginate<T>(items: T[], limit = 100, offset = 0) {
  return {
    total: items.length,
    offset,
    limit,
    ...(offset + limit < items.length ? { nextOffset: offset + limit } : {}),
    items: items.slice(offset, offset + limit)
  }
}

/** Resolves tag names to ids on the board of `columnId`; unknown names are an error, not silently dropped. */
export async function resolveTagIds(columnId: number, tagIds: number[] = [], tagNames: string[] = []) {
  if (!tagNames.length) return tagIds
  const column = await apiFetch<{ boardId: number }>(`/columns/${columnId}`)
  const tags = await apiFetch<{ id: number, name: string }[]>(`/boards/${column.boardId}/tags`)
  const byName = new Map(tags.map(t => [t.name.toLowerCase(), t.id]))
  const missing = tagNames.filter(name => !byName.has(name.toLowerCase()))
  if (missing.length) {
    throw new Error(`Tags inexistentes no board ${column.boardId}: ${missing.join(', ')}. Crie com clicklocal_create_board_tag ou use clicklocal_list_board_tags.`)
  }
  return [...new Set([...tagIds, ...tagNames.map(name => byName.get(name.toLowerCase())!)])]
}
