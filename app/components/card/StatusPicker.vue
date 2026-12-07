<script setup lang="ts">
const props = defineProps<{ columnId: number, name: string, color?: string | null }>()
const emit = defineEmits<{ select: [columnId: number] }>()

const boardStore = useBoardStore()
const items = computed(() => boardStore.columns.map(column => ({
  label: column.name,
  type: 'checkbox' as const,
  checked: column.id === props.columnId,
  onSelect: () => {
    if (column.id !== props.columnId) emit('select', column.id)
  }
})))
</script>

<template>
  <UDropdownMenu :items="items">
    <button
      type="button"
      title="Mudar status"
      class="inline-flex items-center gap-1.5 text-[11px] font-bold rounded-full px-2 py-0.5 shrink-0 cursor-pointer hover:opacity-80"
      :style="{ backgroundColor: `${color || '#888888'}26`, color: color || undefined }"
    >
      <span class="truncate max-w-28">{{ name }}</span>
      <UIcon
        name="i-lucide-chevron-down"
        class="size-3"
      />
    </button>
  </UDropdownMenu>
</template>
