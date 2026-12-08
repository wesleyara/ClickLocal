<script setup lang="ts">
import type { BoardCard } from '~/composables/useBoardStore'
import { CARD_PRIORITY_COLORS } from '#shared/utils/workflow'

const props = defineProps<{ filter: (card: BoardCard) => boolean }>()
const emit = defineEmits<{ open: [id: number] }>()

const store = useBoardStore()
const toast = useToast()

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const today = new Date()
const month = ref(new Date(today.getFullYear(), today.getMonth(), 1))

const monthLabel = computed(() => {
  const label = month.value.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
})

function shiftMonth(delta: number) {
  month.value = new Date(month.value.getFullYear(), month.value.getMonth() + delta, 1)
}

function goToday() {
  month.value = new Date(today.getFullYear(), today.getMonth(), 1)
}

const todayKey = toDateInput(today.toISOString())

/** Six weeks starting on the Sunday on or before the 1st, so the grid never changes height. */
const days = computed(() => {
  const first = month.value
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay())
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12)
    return { date, key: toDateInput(date.toISOString()), inMonth: date.getMonth() === first.getMonth() }
  })
})

const visibleCards = computed(() => store.columns.flatMap(c => c.cards).filter(props.filter))
const columnById = computed(() => new Map(store.columns.map(c => [c.id, c])))

const cardsByDay = computed(() => {
  const map = new Map<string, BoardCard[]>()
  for (const card of visibleCards.value) {
    if (!card.dueDate) continue
    const key = toDateInput(card.dueDate)
    const list = map.get(key)
    if (list) list.push(card)
    else map.set(key, [card])
  }
  return map
})

const undated = computed(() => visibleCards.value.filter(c => !c.dueDate))
const showUndated = ref(true)

function isDone(card: BoardCard) {
  return columnById.value.get(card.columnId)?.category === 'done'
}

// --- drag a card onto a day (or onto "Sem prazo") to change its due date
const draggingId = ref<number | null>(null)
const overKey = ref<string | null>(null)

function onDragStart(event: DragEvent, card: BoardCard) {
  draggingId.value = card.id
  event.dataTransfer?.setData('text/plain', String(card.id))
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function onDragEnd() {
  draggingId.value = null
  overKey.value = null
}

async function onDrop(event: DragEvent, dayKey: string | null) {
  overKey.value = null
  const id = Number(event.dataTransfer?.getData('text/plain') || draggingId.value)
  draggingId.value = null
  const card = visibleCards.value.find(c => c.id === id)
  if (!card) return
  const dueDate = dayKey ? fromDateInput(dayKey) : null
  if (toDateInput(card.dueDate) === toDateInput(dueDate)) return
  try {
    await store.updateCardFields(card.id, { dueDate })
  } catch {
    toast.add({ title: 'Falha ao mudar o prazo', color: 'error' })
  }
}
</script>

<template>
  <div class="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 px-4 sm:px-8 py-4 bg-muted/40 overflow-auto lg:overflow-hidden">
    <div class="flex-1 min-w-0 flex flex-col gap-3 lg:min-h-0">
      <div class="flex items-center gap-2">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="ghost"
          aria-label="Mês anterior"
          @click="shiftMonth(-1)"
        />
        <UButton
          icon="i-lucide-chevron-right"
          size="xs"
          color="neutral"
          variant="ghost"
          aria-label="Próximo mês"
          @click="shiftMonth(1)"
        />
        <span class="text-[15px] font-bold">{{ monthLabel }}</span>
        <UButton
          label="Hoje"
          size="xs"
          color="neutral"
          variant="outline"
          class="ms-2"
          @click="goToday"
        />
        <UButton
          :label="showUndated ? 'Ocultar sem prazo' : `Sem prazo (${undated.length})`"
          icon="i-lucide-calendar-off"
          size="xs"
          color="neutral"
          variant="ghost"
          class="ms-auto"
          @click="showUndated = !showUndated"
        />
      </div>

      <div class="grid grid-cols-7 text-[11px] font-extrabold uppercase tracking-wide text-muted">
        <span
          v-for="weekday in WEEKDAYS"
          :key="weekday"
          class="px-2"
        >{{ weekday }}</span>
      </div>

      <div class="grid grid-cols-7 grid-rows-6 gap-px bg-default border border-default rounded-lg overflow-hidden lg:flex-1 lg:min-h-0 min-w-[640px]">
        <div
          v-for="day in days"
          :key="day.key"
          class="bg-default p-1.5 flex flex-col gap-1 min-h-24 lg:min-h-0 overflow-hidden transition-colors"
          :class="[
            day.inMonth ? '' : 'bg-muted/50',
            overKey === day.key ? 'bg-primary/10!' : ''
          ]"
          @dragover.prevent="overKey = day.key"
          @dragleave="overKey === day.key && (overKey = null)"
          @drop.prevent="onDrop($event, day.key)"
        >
          <span
            class="text-[11.5px] font-bold self-end size-6 grid place-items-center rounded-full"
            :class="day.key === todayKey ? 'bg-primary text-inverted' : day.inMonth ? '' : 'text-dimmed'"
          >{{ day.date.getDate() }}</span>
          <div class="flex flex-col gap-1 overflow-y-auto min-h-0">
            <button
              v-for="card in cardsByDay.get(day.key) ?? []"
              :key="card.id"
              draggable="true"
              class="text-left text-[11.5px] leading-tight rounded-md px-1.5 py-1 border-l-2 bg-elevated hover:bg-accented truncate cursor-grab active:cursor-grabbing shrink-0"
              :class="[
                isDone(card) ? 'line-through text-muted' : '',
                draggingId === card.id ? 'opacity-40' : '',
                dueStatus(card.dueDate, isDone(card)) === 'overdue' ? 'text-error' : ''
              ]"
              :style="{ borderLeftColor: card.priority ? CARD_PRIORITY_COLORS[card.priority] : columnById.get(card.columnId)?.color }"
              :title="`#${card.id} ${card.title} · ${columnById.get(card.columnId)?.name ?? ''}`"
              @dragstart="onDragStart($event, card)"
              @dragend="onDragEnd"
              @click="emit('open', card.id)"
            >
              {{ card.title }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <aside
      v-if="showUndated"
      class="lg:w-64 shrink-0 flex flex-col gap-2 lg:min-h-0 rounded-lg border border-dashed p-2 transition-colors"
      :class="overKey === 'none' ? 'border-primary bg-primary/5' : 'border-default'"
      @dragover.prevent="overKey = 'none'"
      @dragleave="overKey === 'none' && (overKey = null)"
      @drop.prevent="onDrop($event, null)"
    >
      <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted px-1">
        Sem prazo &middot; {{ undated.length }}
      </span>
      <p class="text-[11.5px] text-muted px-1">
        Arraste um card para um dia para definir o prazo, ou para cá para removê-lo.
      </p>
      <div class="flex flex-col gap-1 overflow-y-auto min-h-0">
        <button
          v-for="card in undated"
          :key="card.id"
          draggable="true"
          class="text-left text-[12px] rounded-md px-2 py-1.5 bg-default border border-default hover:border-primary/40 truncate cursor-grab active:cursor-grabbing shrink-0"
          :class="draggingId === card.id ? 'opacity-40' : ''"
          :title="`#${card.id} ${card.title}`"
          @dragstart="onDragStart($event, card)"
          @dragend="onDragEnd"
          @click="emit('open', card.id)"
        >
          <span class="font-mono text-[10.5px] text-muted me-1">#{{ card.id }}</span>{{ card.title }}
        </button>
      </div>
    </aside>
  </div>
</template>
