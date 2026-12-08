/** Workflow concepts shared by the web app, the API and (by value) the MCP server. */

export const COLUMN_CATEGORIES = ['todo', 'doing', 'done'] as const
export type ColumnCategory = typeof COLUMN_CATEGORIES[number]

export const COLUMN_CATEGORY_LABELS: Record<ColumnCategory, string> = {
  todo: 'A fazer',
  doing: 'Em andamento',
  done: 'Feito'
}

export function isColumnCategory(value: unknown): value is ColumnCategory {
  return typeof value === 'string' && (COLUMN_CATEGORIES as readonly string[]).includes(value)
}

/** Order of the stages, so "moving forward" means going to a higher rank. */
export function categoryRank(category: string) {
  const index = (COLUMN_CATEGORIES as readonly string[]).indexOf(category)
  return index === -1 ? 0 : index
}

const ADO_CATEGORY: Record<string, ColumnCategory> = {
  Proposed: 'todo',
  InProgress: 'doing',
  Resolved: 'doing',
  Completed: 'done',
  Removed: 'done'
}

const DONE_NAME = /done|feito|conclu|closed|finaliz|pronto/
const DOING_NAME = /doing|progress|andamento|fazendo|test|review|revis|valida|qa/

/**
 * Best guess of a column's category from its Azure DevOps mapping or, failing that, its name
 * (Done/Feito → done; Doing/In-progress/Testing → doing; anything else, like TO-DO or Bugs → todo).
 * Mirrors the SQL that backfilled existing columns in the phase2_model migration.
 */
export function inferColumnCategory(name: string, adoStateCategory?: string | null): ColumnCategory {
  if (adoStateCategory && ADO_CATEGORY[adoStateCategory]) return ADO_CATEGORY[adoStateCategory]
  const lower = name.toLowerCase()
  if (DONE_NAME.test(lower)) return 'done'
  if (DOING_NAME.test(lower)) return 'doing'
  return 'todo'
}

export const CARD_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const
export type CardPriority = typeof CARD_PRIORITIES[number]

export const CARD_PRIORITY_LABELS: Record<CardPriority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente'
}

export const CARD_PRIORITY_COLORS: Record<CardPriority, string> = {
  low: '#64748b',
  medium: '#0ea5e9',
  high: '#f59e0b',
  urgent: '#ef4444'
}

export function isCardPriority(value: unknown): value is CardPriority {
  return typeof value === 'string' && (CARD_PRIORITIES as readonly string[]).includes(value)
}

/** Higher is more pressing; no priority sorts below "low". */
export function priorityRank(priority: string | null | undefined) {
  return priority ? (CARD_PRIORITIES as readonly string[]).indexOf(priority) + 1 : 0
}

/** `#123` in markdown text: a card reference. Not after a word char or `&` (HTML entities), at most 7 digits. */
export const CARD_REFERENCE = /(^|[^\w&#/])#(\d{1,7})\b/g
