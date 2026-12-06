<script setup lang="ts">
const router = useRouter()
const { boards, refresh } = useBoards()
const open = ref(false)

defineShortcuts({
  meta_k: () => { open.value = true }
})

watch(open, (value) => {
  if (value) refresh()
})

const groups = computed(() => [
  {
    id: 'boards',
    label: 'Boards',
    items: boards.value.map(board => ({
      label: board.name,
      suffix: `${board.cardCount} cards`,
      icon: 'i-lucide-layout-dashboard',
      onSelect: () => {
        open.value = false
        router.push(`/boards/${board.id}`)
      }
    }))
  }
])
</script>

<template>
  <UModal
    v-model:open="open"
    :ui="{ content: 'max-w-md' }"
  >
    <UButton
      icon="i-lucide-search"
      color="neutral"
      variant="outline"
      size="sm"
      class="text-muted whitespace-nowrap"
      @click="open = true"
    >
      <span class="hidden md:inline">Ir para board</span>
      <span class="hidden lg:flex items-center gap-1">
        <UKbd value="meta" />
        <UKbd value="K" />
      </span>
    </UButton>

    <template #content>
      <UCommandPalette
        :groups="groups"
        placeholder="Buscar board..."
        @update:open="open = $event"
      />
    </template>
  </UModal>
</template>
