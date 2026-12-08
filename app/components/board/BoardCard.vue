<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import type { BoardCard } from '~/composables/useBoardStore'
import type { CardChildSummary } from '~/composables/useCard'
import { CARD_PRIORITY_COLORS, CARD_PRIORITY_LABELS } from '#shared/utils/workflow'

const props = defineProps<{ card: BoardCard }>()
const emit = defineEmits<{ delete: [id: number], open: [id: number] }>()

const boardStore = useBoardStore()
const highlight = computed(() => boardStore.highlights[props.card.id])

const toast = useToast()
const { copy } = useClipboard()
function copyId() {
  copy(String(props.card.id))
  toast.add({ title: `#${props.card.id} copiado`, color: 'neutral', duration: 1500 })
}

const expanded = ref(false)
const children = ref<CardChildSummary[] | null>(null)
const loadingChildren = ref(false)

async function loadChildren() {
  loadingChildren.value = children.value === null
  try {
    const detail = await $fetch<{ children: CardChildSummary[] }>(`/api/cards/${props.card.id}`)
    children.value = detail.children
  } finally {
    loadingChildren.value = false
  }
}

async function toggleExpanded() {
  expanded.value = !expanded.value
  if (expanded.value && children.value === null) await loadChildren()
}

// The open child list shows each child's timer: refresh it when a timer below starts or stops.
watch(() => props.card.childRunningTimerStartedAt, () => {
  if (expanded.value) loadChildren()
  else children.value = null
})

const cardDueStatus = computed(() => {
  const category = boardStore.columns.find(c => c.id === props.card.columnId)?.category
  return dueStatus(props.card.dueDate, category === 'done')
})
</script>

<template>
  <div
    class="group bg-default border border-default rounded-[11px] p-3.5 flex flex-col gap-2.5 shadow-xs hover:border-primary/40 hover:shadow-md transition-all cursor-grab active:cursor-grabbing"
    :class="highlight === 'new' ? 'anim-card-enter' : highlight === 'changed' ? 'anim-card-flash' : ''"
    @click="emit('open', card.id)"
  >
    <div
      v-if="card.ado"
      class="flex items-center gap-1.5 flex-wrap text-[11px] font-bold"
    >
      <span class="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
        {{ card.ado.type }} #{{ card.ado.adoId }}
      </span>
      <span class="px-1.5 py-0.5 rounded-md bg-muted/60 text-muted">
        {{ card.ado.state }}
      </span>
      <span class="text-muted font-medium truncate">
        {{ card.ado.project }}
      </span>
    </div>
    <div class="flex items-start gap-2">
      <p class="text-[13.5px] font-semibold leading-snug">
        {{ card.title }}
      </p>
      <button
        type="button"
        class="ms-auto shrink-0 font-mono text-[11px] leading-[1.6] text-dimmed hover:text-default cursor-pointer"
        :title="`Copiar o id #${card.id}`"
        @click.stop="copyId"
      >
        #{{ card.id }}
      </button>
      <UButton
        v-if="!card.ado"
        icon="i-lucide-x"
        size="xs"
        color="neutral"
        variant="ghost"
        class="hidden group-hover:inline-flex shrink-0 -me-1 -mt-1 -ms-1.5"
        @click.stop="emit('delete', card.id)"
      />
    </div>
    <div
      v-if="card.tags.length || card.priority || card.blockedBy.length"
      class="flex items-center gap-1.5 flex-wrap"
    >
      <span
        v-if="card.blockedBy.length"
        class="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-error/15 text-error flex items-center gap-1"
        :title="`Bloqueado por ${card.blockedBy.map(id => `#${id}`).join(', ')}`"
      >
        <UIcon
          name="i-lucide-octagon-x"
          class="size-3"
        />
        Bloqueado
      </span>
      <span
        v-if="card.priority"
        class="text-[11px] font-bold px-1.5 py-0.5 rounded-md flex items-center gap-1"
        :style="{ background: `${CARD_PRIORITY_COLORS[card.priority]}1a`, color: CARD_PRIORITY_COLORS[card.priority] }"
        :title="`Prioridade ${CARD_PRIORITY_LABELS[card.priority].toLowerCase()}`"
      >
        <UIcon
          :name="card.priority === 'urgent' ? 'i-lucide-flame' : 'i-lucide-flag'"
          class="size-3"
        />
        {{ CARD_PRIORITY_LABELS[card.priority] }}
      </span>
      <span
        v-for="tag in card.tags"
        :key="tag.id"
        class="text-[11px] font-bold px-1.5 py-0.5 rounded-md"
        :style="{ background: `${tag.color}1a`, color: tag.color }"
      >
        {{ tag.name }}
      </span>
    </div>
    <div
      v-if="card.dueDate || card.subtaskCount > 0 || card.childCount > 0 || card.runningTimerStartedAt || card.childRunningTimerStartedAt"
      class="flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-[11.5px] text-muted"
    >
      <span
        v-if="card.subtaskCount > 0"
        class="flex items-center gap-1"
      >
        <UIcon
          name="i-lucide-check-square"
          class="size-3"
        />
        {{ card.subtaskDoneCount }}/{{ card.subtaskCount }}
      </span>
      <button
        v-if="card.childCount > 0"
        class="flex items-center gap-1 hover:text-default"
        @click.stop="toggleExpanded"
      >
        <UIcon
          name="i-lucide-git-branch"
          class="size-3"
        />
        {{ card.childCount }}
        <UIcon
          :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="size-3"
        />
      </button>
      <span
        v-if="card.childCount > 0"
        class="flex items-center gap-1"
      >
        <span
          v-for="g in card.childrenByColumn"
          :key="`${g.columnId}-${g.count}`"
          class="anim-pop flex items-center gap-0.5 rounded px-1 text-[10.5px] font-bold"
          :style="{ backgroundColor: (g.color || '#888888') + '26', color: g.color || undefined }"
          :title="`${g.name}: ${g.count}`"
        >
          <span
            class="size-1.5 rounded-full"
            :style="{ backgroundColor: g.color || '#888888' }"
          />{{ g.count }}
        </span>
      </span>
      <RunningTimer
        v-if="card.runningTimerStartedAt"
        :started-at="card.runningTimerStartedAt"
      />
      <RunningTimer
        v-else-if="card.childRunningTimerStartedAt"
        :started-at="card.childRunningTimerStartedAt"
        from-child
      />
      <span
        v-if="card.dueDate"
        class="flex items-center gap-1.5 rounded-md whitespace-nowrap shrink-0"
        :class="cardDueStatus ? `${DUE_STATUS_CLASSES[cardDueStatus]} px-1.5 py-0.5` : ''"
        :title="cardDueStatus ? DUE_STATUS_LABELS[cardDueStatus] : 'Prazo'"
      >
        <UIcon
          :name="cardDueStatus === 'overdue' ? 'i-lucide-calendar-x' : 'i-lucide-calendar'"
          class="size-3"
        />
        {{ formatDueDate(card.dueDate) }}
      </span>
    </div>

    <div
      v-if="expanded"
      class="flex flex-col gap-1.5 -mx-1"
      @click.stop
    >
      <p
        v-if="loadingChildren"
        class="text-[11.5px] text-muted px-1"
      >
        Carregando...
      </p>
      <template v-else>
        <button
          v-for="child in children"
          :key="child.id"
          class="anim-in flex items-center gap-1.5 rounded-lg px-2 py-1.5 bg-muted/60 hover:bg-muted text-left cursor-pointer"
          @click.stop="emit('open', child.id)"
        >
          <UIcon
            name="i-lucide-git-branch"
            class="size-3 text-muted shrink-0"
          />
          <span
            class="text-[12px] flex-1 truncate"
            :class="child.archived ? 'line-through text-muted' : ''"
          >{{ child.title }}</span>
          <span
            class="text-[10.5px] font-bold rounded px-1 shrink-0 truncate max-w-24"
            :style="{ backgroundColor: (child.columnColor || '#888888') + '26', color: child.columnColor || undefined }"
          >{{ child.columnName }}</span>
          <span
            v-if="child.subtaskCount > 0"
            class="text-[10.5px] text-muted shrink-0"
          >{{ child.subtaskDoneCount }}/{{ child.subtaskCount }}</span>
          <RunningTimer
            v-if="child.runningTimerStartedAt || child.childRunningTimerStartedAt"
            :started-at="(child.runningTimerStartedAt || child.childRunningTimerStartedAt)!"
            :from-child="!child.runningTimerStartedAt"
            class="text-[10.5px] shrink-0"
          />
        </button>
      </template>
    </div>
  </div>
</template>
