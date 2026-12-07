export interface CardNode {
  id: number
  parentId: number | null
}

/** Every card below `id`, at any depth. */
export function descendantIds(cards: CardNode[], id: number): number[] {
  const found = new Set<number>([id])
  const queue = [id]
  for (const current of queue) {
    for (const card of cards) {
      if (card.parentId === current && !found.has(card.id)) {
        found.add(card.id)
        queue.push(card.id)
      }
    }
  }
  return queue.slice(1)
}

/** The topmost ancestor of a card (the card itself when it has no parent). */
export function rootCard<T extends CardNode>(byId: Map<number, T>, id: number): T | undefined {
  let card = byId.get(id)
  const seen = new Set<number>()
  while (card && card.parentId !== null && !seen.has(card.id)) {
    seen.add(card.id)
    const parent = byId.get(card.parentId)
    if (!parent) break
    card = parent
  }
  return card
}
