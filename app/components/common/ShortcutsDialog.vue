<script setup lang="ts">
const open = ref(false)

// defineShortcuts already ignores keystrokes typed into inputs and editors
defineShortcuts({
  '?': () => { open.value = true }
})
</script>

<template>
  <UModal
    v-model:open="open"
    title="Atalhos de teclado"
    description="Pressione ? em qualquer tela para abrir esta lista."
  >
    <template #body>
      <ShortcutList />
    </template>
  </UModal>
</template>
