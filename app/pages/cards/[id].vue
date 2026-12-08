<script setup lang="ts">
/** `/cards/123` (the target of `#123` links in markdown): opens the card on its own board. */
const route = useRoute()
const id = Number(route.params.id)

const card = Number.isSafeInteger(id) && id > 0
  ? await $fetch<{ id: number, boardId: number | null }>(`/api/cards/${id}`).catch(() => null)
  : null

if (!card?.boardId) {
  throw createError({ statusCode: 404, statusMessage: 'Card não encontrado', fatal: true })
}

await navigateTo({ path: `/boards/${card.boardId}`, query: { card: card.id } }, { replace: true })
</script>

<template>
  <div />
</template>
