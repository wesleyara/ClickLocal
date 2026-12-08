<script setup lang="ts">
import type { BoardTag } from '~/composables/useBoardStore'
import { CARD_PRIORITIES, CARD_PRIORITY_COLORS, CARD_PRIORITY_LABELS, type CardPriority } from '#shared/utils/workflow'
import { DUE_FILTERS, DUE_FILTER_LABELS, activeFilterCount, emptyBoardFilters, type BoardFilterState, type DueFilter } from '~/composables/useBoardFilters'

const props = defineProps<{ tags: BoardTag[], shown: number, total: number }>()
const filters = defineModel<BoardFilterState>({ required: true })

const priorities = [...CARD_PRIORITIES].reverse()

function patch(change: Partial<BoardFilterState>) {
  filters.value = { ...filters.value, ...change }
}

function toggleIn<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter(v => v !== value) : [...list, value]
}

const priorityItems = computed(() => priorities.map(value => ({
  label: CARD_PRIORITY_LABELS[value],
  icon: value === 'urgent' ? 'i-lucide-flame' : 'i-lucide-flag',
  type: 'checkbox' as const,
  checked: filters.value.priorities.includes(value),
  onSelect: (event: Event) => {
    event.preventDefault()
    patch({ priorities: toggleIn(filters.value.priorities, value) })
  }
})))

const dueItems = computed(() => DUE_FILTERS.map(value => ({
  label: DUE_FILTER_LABELS[value],
  type: 'checkbox' as const,
  checked: filters.value.due === value,
  onSelect: () => patch({ due: filters.value.due === value ? null : value })
})))

const tagSearch = ref('')
const visibleTags = computed(() => {
  const q = tagSearch.value.trim().toLowerCase()
  return q ? props.tags.filter(t => t.name.toLowerCase().includes(q)) : props.tags
})

const count = computed(() => activeFilterCount(filters.value))
const tagById = computed(() => new Map(props.tags.map(t => [t.id, t])))

interface ActiveChip { key: string, label: string, color?: string, icon?: string, remove: () => void }
const chips = computed<ActiveChip[]>(() => {
  const f = filters.value
  return [
    ...(f.q.trim() ? [{ key: 'q', label: `"${f.q.trim()}"`, icon: 'i-lucide-search', remove: () => patch({ q: '' }) }] : []),
    ...f.priorities.map(p => ({ key: `p-${p}`, label: CARD_PRIORITY_LABELS[p], color: CARD_PRIORITY_COLORS[p], icon: 'i-lucide-flag', remove: () => patch({ priorities: f.priorities.filter(x => x !== p) }) })),
    ...f.tagIds.map(id => ({ key: `t-${id}`, label: tagById.value.get(id)?.name ?? `tag ${id}`, color: tagById.value.get(id)?.color, icon: 'i-lucide-tag', remove: () => patch({ tagIds: f.tagIds.filter(x => x !== id) }) })),
    ...(f.due ? [{ key: 'due', label: DUE_FILTER_LABELS[f.due], icon: 'i-lucide-calendar', remove: () => patch({ due: null }) }] : []),
    ...(f.blocked ? [{ key: 'blocked', label: 'Bloqueados', color: 'var(--ui-error)', icon: 'i-lucide-octagon-x', remove: () => patch({ blocked: false }) }] : [])
  ]
})

const searchInput = useTemplateRef('searchInput')
defineExpose({ focusSearch: () => searchInput.value?.inputRef?.focus() })

const triggerClass = (active: boolean) => [
  'inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-md border px-2 py-1 transition-colors',
  active ? 'border-primary/50 bg-primary/10 text-primary' : 'border-default text-muted hover:text-default hover:bg-elevated/60'
]

function priorityIcon(priority: CardPriority) {
  return priority === 'urgent' ? 'i-lucide-flame' : 'i-lucide-flag'
}
</script>

<template>
  <div class="flex flex-col gap-2 min-w-0 flex-1">
    <div class="flex items-center gap-1.5 flex-wrap">
      <UInput
        ref="searchInput"
        :model-value="filters.q"
        icon="i-lucide-search"
        placeholder="Filtrar cards, #id... (/)"
        size="sm"
        class="w-full sm:w-56 lg:w-64"
        :ui="{ trailing: 'pe-1' }"
        @update:model-value="patch({ q: String($event ?? '') })"
      >
        <template
          v-if="filters.q"
          #trailing
        >
          <UButton
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="link"
            aria-label="Limpar busca"
            @click="patch({ q: '' })"
          />
        </template>
      </UInput>

      <UDropdownMenu :items="priorityItems">
        <button
          type="button"
          :class="triggerClass(filters.priorities.length > 0)"
        >
          <UIcon
            :name="filters.priorities.length === 1 ? priorityIcon(filters.priorities[0]!) : 'i-lucide-flag'"
            class="size-3.5"
          />
          Prioridade
          <span
            v-if="filters.priorities.length"
            class="rounded bg-primary text-inverted text-[10px] font-bold px-1 min-w-4 text-center"
          >{{ filters.priorities.length }}</span>
          <UIcon
            name="i-lucide-chevron-down"
            class="size-3 opacity-60"
          />
        </button>
      </UDropdownMenu>

      <UPopover :content="{ align: 'start' }">
        <button
          type="button"
          :class="triggerClass(filters.tagIds.length > 0)"
          :disabled="!tags.length"
        >
          <UIcon
            name="i-lucide-tag"
            class="size-3.5"
          />
          Tags
          <span
            v-if="filters.tagIds.length"
            class="rounded bg-primary text-inverted text-[10px] font-bold px-1 min-w-4 text-center"
          >{{ filters.tagIds.length }}</span>
          <UIcon
            name="i-lucide-chevron-down"
            class="size-3 opacity-60"
          />
        </button>
        <template #content>
          <div class="w-60 p-1.5 flex flex-col gap-1">
            <UInput
              v-if="tags.length > 6"
              v-model="tagSearch"
              icon="i-lucide-search"
              placeholder="Buscar tag..."
              size="xs"
              autofocus
            />
            <div class="max-h-64 overflow-y-auto flex flex-col">
              <button
                v-for="tag in visibleTags"
                :key="tag.id"
                type="button"
                class="flex items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] text-left hover:bg-elevated"
                @click="patch({ tagIds: toggleIn(filters.tagIds, tag.id) })"
              >
                <UCheckbox
                  :model-value="filters.tagIds.includes(tag.id)"
                  tabindex="-1"
                  class="pointer-events-none"
                />
                <span
                  class="size-2 rounded-full shrink-0"
                  :style="{ backgroundColor: tag.color }"
                />
                <span class="truncate">{{ tag.name }}</span>
              </button>
              <p
                v-if="!visibleTags.length"
                class="text-[12px] text-muted px-2 py-1.5"
              >
                Nenhuma tag encontrada.
              </p>
            </div>
          </div>
        </template>
      </UPopover>

      <UDropdownMenu :items="dueItems">
        <button
          type="button"
          :class="triggerClass(!!filters.due)"
        >
          <UIcon
            name="i-lucide-calendar"
            class="size-3.5"
          />
          {{ filters.due ? DUE_FILTER_LABELS[filters.due as DueFilter] : 'Prazo' }}
          <UIcon
            name="i-lucide-chevron-down"
            class="size-3 opacity-60"
          />
        </button>
      </UDropdownMenu>

      <button
        type="button"
        :class="filters.blocked
          ? 'inline-flex items-center gap-1.5 text-[12px] font-semibold rounded-md border px-2 py-1 border-error/50 bg-error/10 text-error'
          : triggerClass(false)"
        :aria-pressed="filters.blocked"
        title="Mostrar só cards bloqueados"
        @click="patch({ blocked: !filters.blocked })"
      >
        <UIcon
          name="i-lucide-octagon-x"
          class="size-3.5"
        />
        Bloqueados
      </button>

      <div
        v-if="count"
        class="flex items-center gap-2 ms-auto text-[12px]"
      >
        <span class="text-muted">
          <strong class="text-default">{{ shown }}</strong> de {{ total }} cards
        </span>
        <UButton
          label="Limpar filtros"
          icon="i-lucide-filter-x"
          size="xs"
          color="neutral"
          variant="ghost"
          @click="filters = emptyBoardFilters()"
        />
      </div>
    </div>

    <div
      v-if="chips.length"
      class="flex items-center gap-1.5 flex-wrap"
    >
      <span
        v-for="chip in chips"
        :key="chip.key"
        class="inline-flex items-center gap-1 text-[11.5px] font-semibold rounded-full ps-2 pe-0.5 py-0.5 border"
        :style="chip.color ? { color: chip.color, borderColor: `color-mix(in oklab, ${chip.color} 40%, transparent)`, backgroundColor: `color-mix(in oklab, ${chip.color} 10%, transparent)` } : undefined"
        :class="chip.color ? '' : 'border-default bg-elevated/60'"
      >
        <UIcon
          v-if="chip.icon"
          :name="chip.icon"
          class="size-3"
        />
        {{ chip.label }}
        <button
          type="button"
          class="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
          :aria-label="`Remover filtro ${chip.label}`"
          @click="chip.remove"
        >
          <UIcon
            name="i-lucide-x"
            class="size-3"
          />
        </button>
      </span>
    </div>
  </div>
</template>
