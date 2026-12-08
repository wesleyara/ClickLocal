<script setup lang="ts">
/** Marks something done by an agent through the MCP; renders nothing for the user's own changes. */
defineProps<{ actor: string | null | undefined }>()
</script>

<template>
  <span
    v-if="actor"
    class="inline-flex items-center gap-1 text-[10px] font-bold text-violet-600 dark:text-violet-300 bg-violet-500/10 rounded-md px-1.5 py-0.5 max-w-40"
    :title="`Feito pelo agente ${actor} via MCP`"
  >
    <UIcon
      name="i-lucide-bot"
      class="size-2.5 shrink-0"
    />
    <span class="truncate">{{ actor }}</span>
  </span>
</template>
