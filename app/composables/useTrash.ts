interface RestoreResult {
  kind: 'board' | 'column' | 'card'
  entityId: number
  boardId: number | null
}

/** Restoring from the trash, and the "moved to the trash" toast with an undo button shown after every delete. */
export function useTrash() {
  const toast = useToast()

  async function restore(trashItemId: number) {
    try {
      const result = await $fetch<RestoreResult>(`/api/trash/${trashItemId}/restore`, { method: 'POST' })
      const to = result.boardId ? `/boards/${result.boardId}` : undefined
      toast.add({
        title: 'Restaurado',
        color: 'success',
        actions: to ? [{ label: 'Abrir board', to }] : undefined
      })
      return result
    } catch (error) {
      toast.add({
        title: 'Não foi possível restaurar',
        description: (error as { data?: { statusMessage?: string } })?.data?.statusMessage,
        color: 'error'
      })
      throw error
    }
  }

  function notifyTrashed(trashItemId: number | undefined, what: string, onRestored?: (result: RestoreResult) => unknown) {
    toast.add({
      title: `${what} na lixeira`,
      description: 'Dá para restaurar por 30 dias em Configurações › Lixeira.',
      icon: 'i-lucide-trash-2',
      actions: trashItemId
        ? [{
            label: 'Desfazer',
            icon: 'i-lucide-undo-2',
            onClick: async () => {
              const result = await restore(trashItemId)
              await onRestored?.(result)
            }
          }]
        : undefined
    })
  }

  return { restore, notifyTrashed }
}
