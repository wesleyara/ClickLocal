<script setup lang="ts">
import { refDebounced } from '@vueuse/core'

interface CardHit {
  id: number
  title: string
  boardId: number
  boardName: string
  columnName: string
  columnColor: string
  archived: boolean
}

const router = useRouter()
const { boards, refresh } = useBoards()
const open = ref(false)
const searchTerm = ref('')
const debouncedTerm = refDebounced(searchTerm, 200)
const cardHits = ref<CardHit[]>([])
const searching = ref(false)

defineShortcuts({
  meta_k: () => { open.value = true }
})

watch(open, (value) => {
  if (value) refresh()
  else searchTerm.value = ''
})

// Cards come from the server (title, description, comments, `#id`) across every board.
let requestId = 0
watch(debouncedTerm, async (term) => {
  const q = term.trim()
  const current = ++requestId
  if (q.length < 2 && !/^#?\d+$/.test(q)) {
    cardHits.value = []
    return
  }
  searching.value = true
  try {
    const result = await $fetch<{ cards: CardHit[] }>('/api/search/cards', { query: { q, limit: 20 } })
    if (current === requestId) cardHits.value = result.cards
  } catch {
    if (current === requestId) cardHits.value = []
  } finally {
    if (current === requestId) searching.value = false
  }
})

function go(path: string) {
  open.value = false
  router.push(path)
}

const groups = computed(() => [
  {
    id: 'boards',
    label: 'Boards',
    items: boards.value.map(board => ({
      label: board.name,
      suffix: `${board.cardCount} cards`,
      icon: 'i-lucide-layout-dashboard',
      onSelect: () => go(`/boards/${board.id}`)
    }))
  },
  {
    id: 'cards',
    label: 'Cards',
    // results are already filtered by the server; fuzzy-filtering again would drop description/comment matches
    ignoreFilter: true,
    items: cardHits.value.map(card => ({
      label: `#${card.id} ${card.title}`,
      suffix: `${card.boardName} · ${card.columnName}`,
      icon: card.archived ? 'i-lucide-archive' : 'i-lucide-square-kanban',
      onSelect: () => go(`/boards/${card.boardId}?card=${card.id}`)
    }))
  }
])
</script>

<template>
  <UModal
    v-model:open="open"
    :ui="{ content: 'max-w-xl' }"
  >
    <UButton
      icon="i-lucide-search"
      color="neutral"
      variant="outline"
      size="sm"
      class="text-muted whitespace-nowrap"
      @click="open = true"
    >
      <span class="hidden md:inline">Buscar</span>
      <span class="hidden lg:flex items-center gap-1">
        <UKbd value="meta" />
        <UKbd value="K" />
      </span>
    </UButton>

    <template #content>
      <UCommandPalette
        v-model:search-term="searchTerm"
        :groups="groups"
        :loading="searching"
        placeholder="Buscar board ou card (título, descrição, comentário, #id)..."
        @update:open="open = $event"
      />
    </template>
  </UModal>
</template>
