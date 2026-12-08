import { categoryRank } from '#shared/utils/workflow'

/**
 * Moving a card with open blockers to a later stage (todo → doing → done) only warns: the user confirms and the move
 * goes ahead. Returns true when the move should happen.
 */
export function useBlockedMoveConfirm() {
  const store = useBoardStore()
  const { confirm } = useConfirm()

  return async function confirmBlockedMove(move: { cardId: number, blockedBy: number[], fromColumnId: number, toColumnId: number }) {
    const from = store.columns.find(c => c.id === move.fromColumnId)
    const to = store.columns.find(c => c.id === move.toColumnId)
    if (!move.blockedBy.length || !from || !to || categoryRank(to.category) <= categoryRank(from.category)) return true

    return confirm({
      title: `#${move.cardId} ainda está bloqueado`,
      description: `Bloqueado por ${move.blockedBy.map(id => `#${id}`).join(', ')}. Mover para "${to.name}" mesmo assim?`,
      confirmLabel: 'Mover mesmo assim'
    })
  }
}
