import { apiFetch } from '../http-client.js'
import { AdoBoardBlockedError } from '../errors.js'

interface AzureDevOpsConnection {
  boardId: number | null
}

interface Card {
  id: number
  columnId: number
  boardId: number | null
  [key: string]: unknown
}

interface Scope {
  boardId: number | null
  columnIds: Set<number>
}

/**
 * The protected scope barely ever changes, but a batch tool may check dozens of cards: keep it for a few seconds so one
 * tool call costs one lookup, and only fetch the board's columns (never the whole board with its cards).
 */
const SCOPE_TTL_MS = 5000
let cached: { at: number, scope: Promise<Scope> } | null = null

async function fetchScope(): Promise<Scope> {
  const conn = await apiFetch<AzureDevOpsConnection | null>('/integrations/azure-devops')
  const boardId = conn?.boardId ?? null
  if (boardId == null) return { boardId: null, columnIds: new Set<number>() }

  const columns = await apiFetch<{ id: number }[]>(`/boards/${boardId}/columns`)
  return { boardId, columnIds: new Set(columns.map(c => c.id)) }
}

function loadAdoProtectedScope(): Promise<Scope> {
  if (!cached || Date.now() - cached.at > SCOPE_TTL_MS) {
    const scope = fetchScope()
    cached = { at: Date.now(), scope }
    // never cache a failure
    scope.catch(() => {
      if (cached?.scope === scope) cached = null
    })
  }
  return cached.scope
}

export async function getAdoProtectedBoardId(): Promise<number | null> {
  const scope = await loadAdoProtectedScope()
  return scope.boardId
}

export async function assertBoardAllowed(boardId: number): Promise<void> {
  const scope = await loadAdoProtectedScope()
  if (scope.boardId === boardId) throw new AdoBoardBlockedError()
}

export async function assertColumnAllowed(columnId: number): Promise<void> {
  const scope = await loadAdoProtectedScope()
  if (scope.columnIds.has(columnId)) throw new AdoBoardBlockedError()
}

/** Fetches the card (its detail is usually what the tool returns anyway) and checks its board. */
export async function assertCardAllowed(cardId: number): Promise<Card> {
  const [card, scope] = await Promise.all([apiFetch<Card>(`/cards/${cardId}`), loadAdoProtectedScope()])
  if (scope.columnIds.has(card.columnId) || (card.boardId != null && card.boardId === scope.boardId)) {
    throw new AdoBoardBlockedError()
  }
  return card
}
