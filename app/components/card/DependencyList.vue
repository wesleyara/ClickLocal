<script setup lang="ts">
import type { CardDependencies, CardDependencySummary } from '~/composables/useCard'

const props = defineProps<{ cardId: number, dependencies: CardDependencies }>()
const emit = defineEmits<{
  add: [blockerId: number]
  remove: [blockerId: number]
  open: [id: number]
}>()

const adding = ref(false)
const query = ref('')
const input = useTemplateRef('input')

// `autofocus` doesn't survive the modal's focus trap, so focus once the field is rendered.
watch(adding, async (open) => {
  if (!open) return
  await nextTick()
  input.value?.inputRef?.focus()
})

interface SearchHit { id: number, title: string, columnName: string, columnColor: string }
const hits = ref<SearchHit[]>([])
let searchTimer: ReturnType<typeof setTimeout> | undefined

watch(query, (value) => {
  clearTimeout(searchTimer)
  const text = value.trim().replace(/^#/, '')
  if (!text) {
    hits.value = []
    return
  }
  searchTimer = setTimeout(async () => {
    const taken = new Set([props.cardId, ...props.dependencies.blockedBy.map(b => b.id)])
    const result = await $fetch<{ cards: SearchHit[] }>('/api/search/cards', { query: { q: text, limit: 8 } })
    hits.value = result.cards.filter(c => !taken.has(c.id))
  }, 200)
})

function pick(id: number) {
  emit('add', id)
  query.value = ''
  adding.value = false
}

function submit() {
  const id = Number(query.value.trim().replace(/^#/, ''))
  if (Number.isSafeInteger(id) && id > 0) pick(id)
  else if (hits.value[0]) pick(hits.value[0].id)
}

function chipStyle(dep: CardDependencySummary) {
  return { backgroundColor: `${dep.columnColor}26`, color: dep.columnColor }
}
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <div class="flex items-center justify-between">
      <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted flex items-center gap-1.5">
        Bloqueado por &middot; {{ dependencies.blockedBy.length }}
        <span
          v-if="dependencies.blocked"
          class="text-[10px] font-bold rounded-md px-1.5 py-0.5 bg-error/15 text-error normal-case tracking-normal"
        >Bloqueado</span>
      </span>
      <UButton
        icon="i-lucide-plus"
        size="xs"
        color="neutral"
        variant="ghost"
        title="Adicionar bloqueador"
        @click="adding = !adding"
      />
    </div>

    <div
      v-if="adding"
      class="flex flex-col gap-1"
    >
      <UInput
        ref="input"
        v-model="query"
        size="sm"
        placeholder="#id ou título do card"
        @keydown.enter="submit"
        @keydown.esc="adding = false"
      />
      <button
        v-for="hit in hits"
        :key="hit.id"
        class="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-elevated text-left text-[12px]"
        @click="pick(hit.id)"
      >
        <span class="font-mono text-muted text-[11px]">#{{ hit.id }}</span>
        <span class="flex-1 truncate">{{ hit.title }}</span>
        <span
          class="text-[10.5px] font-bold rounded px-1 shrink-0"
          :style="{ backgroundColor: `${hit.columnColor}26`, color: hit.columnColor }"
        >{{ hit.columnName }}</span>
      </button>
    </div>

    <div
      v-for="dep in dependencies.blockedBy"
      :key="dep.id"
      class="group flex items-center gap-2 px-2.5 py-1.5 border rounded-lg"
      :class="dep.open ? 'border-error/40' : 'border-default opacity-70'"
    >
      <UIcon
        :name="dep.open ? 'i-lucide-octagon-x' : 'i-lucide-circle-check'"
        class="size-3.5 shrink-0"
        :class="dep.open ? 'text-error' : 'text-success'"
      />
      <button
        class="flex-1 min-w-0 text-left text-[12.5px] truncate hover:underline"
        :class="dep.open ? '' : 'line-through'"
        @click="emit('open', dep.id)"
      >
        <span class="font-mono text-muted text-[11px]">#{{ dep.id }}</span> {{ dep.title }}
      </button>
      <span
        class="text-[10.5px] font-bold rounded px-1 shrink-0 truncate max-w-24"
        :style="chipStyle(dep)"
      >{{ dep.columnName }}</span>
      <UButton
        icon="i-lucide-x"
        size="xs"
        color="neutral"
        variant="ghost"
        class="opacity-0 group-hover:opacity-100"
        @click="emit('remove', dep.id)"
      />
    </div>

    <template v-if="dependencies.blocking.length">
      <span class="text-[11px] font-bold text-muted mt-1">Bloqueia</span>
      <button
        v-for="dep in dependencies.blocking"
        :key="dep.id"
        class="flex items-center gap-2 px-2.5 py-1.5 border border-default rounded-lg text-left text-[12.5px] hover:bg-elevated"
        @click="emit('open', dep.id)"
      >
        <UIcon
          name="i-lucide-arrow-right"
          class="size-3.5 shrink-0 text-muted"
        />
        <span class="flex-1 min-w-0 truncate"><span class="font-mono text-muted text-[11px]">#{{ dep.id }}</span> {{ dep.title }}</span>
        <span
          class="text-[10.5px] font-bold rounded px-1 shrink-0 truncate max-w-24"
          :style="chipStyle(dep)"
        >{{ dep.columnName }}</span>
      </button>
    </template>
  </div>
</template>
