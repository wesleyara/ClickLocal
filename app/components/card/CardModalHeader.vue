<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import type { CardDetail } from '~/composables/useCard'
import type { BoardColumnWithCards } from '~/composables/useBoardStore'
import { CARD_PRIORITIES, CARD_PRIORITY_COLORS, CARD_PRIORITY_LABELS, type CardPriority } from '#shared/utils/workflow'

/** The card modal's header: id, status, priority, due date, title and the window actions. */
const props = defineProps<{
  card: CardDetail
  canGoBack: boolean
  currentColumn: BoardColumnWithCards | null
  fullscreen: boolean
}>()
const emit = defineEmits<{
  back: []
  move: [columnId: number]
  priority: [priority: CardPriority | null]
  dueDate: [dueDate: string | null]
  title: [title: string]
  toggleArchive: []
  toggleFullscreen: []
  close: []
}>()

const { workItemUrl } = useAdoConnection()
const toast = useToast()
const { copy } = useClipboard()

function copyCardId(id: number) {
  copy(String(id))
  toast.add({ title: `#${id} copiado`, color: 'neutral', duration: 1500 })
}

const parentBreadcrumbUrl = computed(() => {
  const ado = props.card.ado
  if (!ado?.parentAdoId) return null
  return workItemUrl(ado.project, ado.parentAdoId)
})

const priorityItems = computed(() => [
  ...[...CARD_PRIORITIES].reverse().map(value => ({
    label: CARD_PRIORITY_LABELS[value],
    type: 'checkbox' as const,
    checked: props.card.priority === value,
    onSelect: () => emit('priority', value)
  })),
  { label: 'Sem prioridade', type: 'checkbox' as const, checked: !props.card.priority, onSelect: () => emit('priority', null) }
])

const cardDueStatus = computed(() => dueStatus(props.card.dueDate, props.currentColumn?.category === 'done'))

const editingTitle = ref(false)
const titleDraft = ref('')
watch(() => props.card.id, () => {
  editingTitle.value = false
})

function startEditTitle() {
  titleDraft.value = props.card.title
  editingTitle.value = true
}

function submitTitle() {
  if (!editingTitle.value) return
  editingTitle.value = false
  const title = titleDraft.value.trim()
  if (title && title !== props.card.title) emit('title', title)
}
</script>

<template>
  <div class="px-4 sm:px-6 py-4 sm:py-5 border-b border-default flex items-start justify-between gap-3">
    <div class="min-w-0">
      <button
        v-if="canGoBack"
        class="flex items-center gap-1 text-[12px] font-bold text-muted hover:text-default mb-1.5"
        @click="emit('back')"
      >
        <UIcon
          name="i-lucide-chevron-left"
          class="size-3.5"
        />
        Voltar
      </button>
      <div
        v-if="card.ado"
        class="flex items-center gap-1 text-[11px] font-bold text-muted mb-1 flex-wrap"
      >
        <span>{{ card.ado.project }}</span>
        <template v-if="card.ado.parentAdoId">
          <UIcon
            name="i-lucide-chevron-right"
            class="size-3"
          />
          <a
            v-if="parentBreadcrumbUrl"
            :href="parentBreadcrumbUrl"
            target="_blank"
            rel="noopener"
            class="hover:text-default hover:underline"
          >{{ card.ado.parentType }} #{{ card.ado.parentAdoId }} {{ card.ado.parentTitle }}</a>
          <span v-else>{{ card.ado.parentType }} #{{ card.ado.parentAdoId }} {{ card.ado.parentTitle }}</span>
        </template>
      </div>
      <div class="flex items-center gap-2 mb-0.5">
        <button
          type="button"
          class="text-[11px] font-bold font-mono text-muted hover:text-default cursor-pointer"
          :title="`Copiar o id #${card.id}`"
          @click="copyCardId(card.id)"
        >
          #{{ card.id }}
        </button>
        <StatusPicker
          v-if="currentColumn"
          :column-id="currentColumn.id"
          :name="currentColumn.name"
          :color="currentColumn.color"
          @select="emit('move', $event)"
        />
        <UDropdownMenu :items="priorityItems">
          <button
            type="button"
            title="Prioridade"
            class="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 shrink-0 cursor-pointer hover:opacity-80"
            :class="card.priority ? '' : 'text-muted bg-muted/60'"
            :style="card.priority ? { backgroundColor: `${CARD_PRIORITY_COLORS[card.priority]}26`, color: CARD_PRIORITY_COLORS[card.priority] } : undefined"
          >
            <UIcon
              :name="card.priority === 'urgent' ? 'i-lucide-flame' : 'i-lucide-flag'"
              class="size-3"
            />
            {{ card.priority ? CARD_PRIORITY_LABELS[card.priority] : 'Prioridade' }}
          </button>
        </UDropdownMenu>
        <DatePicker
          :model-value="card.dueDate"
          @update:model-value="emit('dueDate', $event)"
        >
          <button
            type="button"
            title="Prazo"
            class="inline-flex items-center gap-1 text-[11px] rounded-full px-2 py-0.5 shrink-0 cursor-pointer hover:opacity-80"
            :class="cardDueStatus ? DUE_STATUS_CLASSES[cardDueStatus] : card.dueDate ? 'font-bold bg-muted/60' : 'font-bold text-muted bg-muted/60'"
          >
            <UIcon
              name="i-lucide-calendar"
              class="size-3"
            />
            {{ card.dueDate ? formatDueDate(card.dueDate) : 'Prazo' }}
            <span
              v-if="cardDueStatus"
              class="font-normal"
            >· {{ DUE_STATUS_LABELS[cardDueStatus] }}</span>
          </button>
        </DatePicker>
        <span
          v-if="card.dependencies.blocked"
          class="inline-flex items-center gap-1 text-[11px] font-bold rounded-full px-2 py-0.5 bg-error/15 text-error"
        >
          <UIcon
            name="i-lucide-octagon-x"
            class="size-3"
          />
          Bloqueado
        </span>
      </div>
      <UInput
        v-if="editingTitle"
        v-model="titleDraft"
        autofocus
        size="lg"
        :ui="{ base: 'text-[17px] sm:text-[19px] font-extrabold tracking-tight' }"
        class="w-full"
        @keydown.enter="submitTitle"
        @keydown.esc="editingTitle = false"
        @blur="submitTitle"
      />
      <p
        v-else
        class="text-[17px] sm:text-[19px] font-extrabold tracking-tight leading-snug"
        :class="card.ado ? '' : 'cursor-text hover:opacity-80'"
        @click="card.ado ? undefined : startEditTitle()"
      >
        {{ card.title }}
      </p>
      <span
        v-if="card.archived"
        class="inline-flex items-center gap-1 text-[11px] font-bold text-muted mt-1.5"
      >
        <UIcon
          name="i-lucide-archive"
          class="size-3"
        />
        Arquivado
      </span>
    </div>
    <div class="flex items-center gap-1 shrink-0">
      <UButton
        v-if="card.ado"
        icon="i-lucide-external-link"
        size="xs"
        color="neutral"
        variant="ghost"
        :to="workItemUrl(card.ado.project, card.ado.adoId) ?? undefined"
        target="_blank"
      >
        <span class="hidden sm:inline">Abrir no ADO</span>
      </UButton>
      <UButton
        :icon="card.archived ? 'i-lucide-archive-restore' : 'i-lucide-archive'"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="emit('toggleArchive')"
      >
        <span class="hidden sm:inline">{{ card.archived ? 'Desarquivar' : 'Arquivar' }}</span>
      </UButton>
      <UButton
        :icon="fullscreen ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="emit('toggleFullscreen')"
      />
      <UButton
        icon="i-lucide-x"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="emit('close')"
      />
    </div>
  </div>
</template>
