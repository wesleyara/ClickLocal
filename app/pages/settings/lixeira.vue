<script setup lang="ts">
interface TrashItem {
  id: number
  kind: 'board' | 'column' | 'card'
  entityId: number
  title: string
  boardId: number | null
  boardName: string | null
  cardCount: number
  deletedAt: string
  expiresAt: string
}

const toast = useToast()
const { confirm } = useConfirm()
const { restore } = useTrash()

// Client-only: dates and "days left" depend on the browser's clock and timezone, not the server's.
const { data: items, status, refresh } = useFetch<TrashItem[]>('/api/trash', { default: () => [], server: false })
const busy = ref<number | 'all' | null>(null)

const KIND = {
  board: { label: 'Board', icon: 'i-lucide-layout-dashboard' },
  column: { label: 'Coluna', icon: 'i-lucide-columns-3' },
  card: { label: 'Card', icon: 'i-lucide-square' }
} as const

function errorMessage(error: unknown) {
  return (error as { data?: { statusMessage?: string } })?.data?.statusMessage
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function daysLeft(value: string) {
  const days = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000)
  return days <= 1 ? 'some amanhã' : `some em ${days} dias`
}

function detail(item: TrashItem) {
  const cards = item.cardCount === 1 ? '1 card' : `${item.cardCount} cards`
  if (item.kind === 'board') return cards
  if (item.kind === 'column') return `${item.boardName} · ${cards}`
  return item.cardCount > 1 ? `${item.boardName} · com ${item.cardCount - 1} filho(s)` : item.boardName
}

async function handleRestore(item: TrashItem) {
  busy.value = item.id
  try {
    await restore(item.id)
    await refresh()
  } finally {
    busy.value = null
  }
}

async function handleDelete(item: TrashItem) {
  const ok = await confirm({
    title: `Excluir "${item.title}" definitivamente?`,
    description: 'Some da lixeira junto com os anexos. Não dá para desfazer, a não ser restaurando um backup.',
    confirmLabel: 'Excluir definitivamente'
  })
  if (!ok) return

  busy.value = item.id
  try {
    await $fetch(`/api/trash/${item.id}`, { method: 'DELETE' })
    await refresh()
  } catch (error) {
    toast.add({ title: 'Falha ao excluir', description: errorMessage(error), color: 'error' })
  } finally {
    busy.value = null
  }
}

async function handleEmpty() {
  const ok = await confirm({
    title: `Esvaziar a lixeira (${items.value.length} item(ns))?`,
    description: 'Tudo que está aqui é apagado de vez, junto com os anexos. Não dá para desfazer, a não ser restaurando um backup.',
    confirmLabel: 'Esvaziar lixeira'
  })
  if (!ok) return

  busy.value = 'all'
  try {
    await $fetch('/api/trash', { method: 'DELETE' })
    await refresh()
  } catch (error) {
    toast.add({ title: 'Falha ao esvaziar', description: errorMessage(error), color: 'error' })
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div class="px-4 sm:px-8 py-6 sm:py-10 max-w-3xl mx-auto flex flex-col gap-6">
    <div>
      <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">
        Lixeira
      </h1>
      <p class="text-sm text-muted mt-1">
        Boards, colunas e cards excluídos ficam aqui por 30 dias, pela interface ou pelo MCP. Restaurar traz tudo de volta:
        cards filhos, subtasks, tags, comentários, horas e anexos. Depois de 30 dias, o item é apagado de vez. Veja os detalhes na
        <NuxtLink
          to="/docs/backup#lixeira"
          class="text-primary underline"
        >documentação</NuxtLink>.
      </p>
    </div>

    <div
      v-if="status === 'success' && !items.length"
      class="bg-default border border-default rounded-2xl p-8 text-center text-sm text-muted"
    >
      A lixeira está vazia.
    </div>

    <div
      v-else-if="items.length"
      class="bg-default border border-default rounded-2xl overflow-hidden"
    >
      <div class="flex items-center justify-between gap-3 px-4 py-3 border-b border-default">
        <span class="text-[12.5px] text-muted">{{ items.length }} item(ns)</span>
        <UButton
          label="Esvaziar lixeira"
          icon="i-lucide-trash-2"
          color="error"
          variant="outline"
          :loading="busy === 'all'"
          :disabled="busy !== null"
          @click="handleEmpty"
        />
      </div>

      <ul class="divide-y divide-default">
        <li
          v-for="item in items"
          :key="item.id"
          class="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3"
        >
          <div class="flex items-center gap-3 min-w-0 flex-1">
            <div class="size-10 shrink-0 rounded-lg bg-elevated flex items-center justify-center">
              <UIcon
                :name="KIND[item.kind].icon"
                class="size-5 text-muted"
              />
            </div>
            <div class="min-w-0">
              <p class="text-[13.5px] font-bold truncate">
                {{ item.title }}
              </p>
              <p class="text-[12px] text-muted truncate">
                {{ KIND[item.kind].label }} &middot; {{ detail(item) }}
              </p>
              <p class="text-[11.5px] text-dimmed">
                Excluído em {{ formatDate(item.deletedAt) }} &middot; {{ daysLeft(item.expiresAt) }}
              </p>
            </div>
          </div>
          <div class="flex gap-2 justify-end shrink-0">
            <UButton
              label="Restaurar"
              icon="i-lucide-undo-2"
              size="sm"
              :loading="busy === item.id"
              :disabled="busy !== null"
              @click="handleRestore(item)"
            />
            <UButton
              icon="i-lucide-trash-2"
              size="sm"
              color="error"
              variant="ghost"
              aria-label="Excluir definitivamente"
              :disabled="busy !== null"
              @click="handleDelete(item)"
            />
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
