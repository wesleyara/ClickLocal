<script setup lang="ts">
import type { BoardCard, BoardTag } from '~/composables/useBoardStore'
import { CARD_PRIORITIES, CARD_PRIORITY_COLORS, CARD_PRIORITY_LABELS, priorityRank, type CardPriority } from '#shared/utils/workflow'

const props = defineProps<{ filter: (card: BoardCard) => boolean, tags: BoardTag[] }>()
const emit = defineEmits<{ open: [id: number], counts: [counts: { shown: number, total: number }] }>()

const store = useBoardStore()
const toast = useToast()
const { confirm } = useConfirm()
const confirmBlockedMove = useBlockedMoveConfirm()

type SortKey = 'id' | 'title' | 'status' | 'priority' | 'due'
const sortKey = ref<SortKey>('status')
const sortDir = ref<1 | -1>(1)

function setSort(key: SortKey) {
  if (sortKey.value === key) sortDir.value = sortDir.value === 1 ? -1 : 1
  else {
    sortKey.value = key
    sortDir.value = key === 'priority' ? -1 : 1
  }
}

const columnIndex = computed(() => new Map(store.columns.map((c, i) => [c.id, i])))
const columnById = computed(() => new Map(store.columns.map(c => [c.id, c])))

function sortCards(cards: BoardCard[]) {
  const value = (card: BoardCard): number | string => {
    switch (sortKey.value) {
      case 'id': return card.id
      case 'title': return card.title.toLowerCase()
      case 'status': return (columnIndex.value.get(card.columnId) ?? 0) * 1e9 + card.position
      case 'priority': return priorityRank(card.priority)
      case 'due': return card.dueDate ? new Date(card.dueDate).getTime() : (sortDir.value === 1 ? Infinity : -Infinity)
    }
  }
  return [...cards].sort((a, b) => {
    const va = value(a)
    const vb = value(b)
    if (va === vb) return a.id - b.id
    return (va < vb ? -1 : 1) * sortDir.value
  })
}

// --- child cards: the board payload only has top-level cards, so children are loaded per parent
interface SearchHit {
  id: number
  title: string
  columnId: number
  parentId: number | null
  priority: CardPriority | null
  dueDate: string | null
  archived: boolean
  tags: BoardTag[]
  blockedBy: number[]
}

const children = ref<Record<number, BoardCard[]>>({})
const expanded = ref<Set<number>>(new Set())
const loadingChildren = ref(false)

const childParent = computed(() => {
  const map = new Map<number, number>()
  for (const [parentId, list] of Object.entries(children.value)) for (const child of list) map.set(child.id, Number(parentId))
  return map
})

function isChild(card: BoardCard) {
  return childParent.value.has(card.id)
}

function toListCard(hit: SearchHit): BoardCard {
  return {
    id: hit.id,
    columnId: hit.columnId,
    title: hit.title,
    description: null,
    position: hit.id,
    dueDate: hit.dueDate,
    priority: hit.priority,
    archived: hit.archived,
    blockedBy: hit.blockedBy,
    subtaskCount: 0,
    subtaskDoneCount: 0,
    childCount: 0,
    childrenByColumn: [],
    tags: hit.tags,
    hasRunningTimer: false,
    runningTimerStartedAt: null,
    childRunningTimerStartedAt: null,
    ado: null
  }
}

// --- timers: top-level cards carry theirs (own or from a child); child rows get it from the running entry
const runningEntry = ref<{ cardId: number, startedAt: string } | null>(null)

async function loadRunning() {
  try {
    runningEntry.value = await $fetch<{ cardId: number, startedAt: string } | null>('/api/time-entries/running')
  } catch {
    runningEntry.value = null
  }
}

/** The timer a row shows: its own, or (top-level cards) one running on a child. */
function rowTimer(card: BoardCard): { startedAt: string, fromChild: boolean } | null {
  if (card.runningTimerStartedAt) return { startedAt: card.runningTimerStartedAt, fromChild: false }
  if (runningEntry.value?.cardId === card.id) return { startedAt: runningEntry.value.startedAt, fromChild: false }
  if (card.childRunningTimerStartedAt) return { startedAt: card.childRunningTimerStartedAt, fromChild: true }
  return null
}

// the board patches parents when a timer starts or stops (here or over SSE): follow it for child rows
watch(
  () => store.columns.flatMap(c => c.cards).map(c => `${c.id}:${c.runningTimerStartedAt}:${c.childRunningTimerStartedAt}`).join('|'),
  loadRunning
)
onMounted(loadRunning)

// --- new card from the list
const creating = ref(false)
const newTitle = ref('')
const newColumnId = ref<number | null>(null)
const savingNew = ref(false)
const newTitleInput = useTemplateRef<{ inputRef?: HTMLInputElement }>('newTitleInput')

const defaultColumnId = computed(() => (store.columns.find(c => c.category === 'todo') ?? store.columns[0])?.id ?? null)
const newColumn = computed(() => columnById.value.get(newColumnId.value ?? defaultColumnId.value ?? -1))
const newColumnItems = computed(() => store.columns.map(column => ({
  label: column.name,
  type: 'checkbox' as const,
  checked: newColumn.value?.id === column.id,
  onSelect: () => { newColumnId.value = column.id }
})))

function startCreating() {
  creating.value = true
  nextTick(() => newTitleInput.value?.inputRef?.focus())
}

function cancelCreating() {
  creating.value = false
  newTitle.value = ''
}

async function submitNew() {
  const title = newTitle.value.trim()
  const columnId = newColumn.value?.id
  if (!title || !columnId || savingNew.value) return
  savingNew.value = true
  try {
    await store.createCard(columnId, title)
    newTitle.value = ''
    // stays open for the next one; Esc closes
    nextTick(() => newTitleInput.value?.inputRef?.focus())
  } catch {
    toast.add({ title: 'Falha ao criar o card', color: 'error' })
  } finally {
    savingNew.value = false
  }
}

defineExpose({ startCreating })

/**
 * Every child card of the board in a few paged requests (the search endpoint caps at 200 per page),
 * so filters also reach children of collapsed parents.
 */
async function loadChildren() {
  const boardId = store.board?.id
  if (!boardId) return
  loadingChildren.value = true
  try {
    const hits: SearchHit[] = []
    for (let offset = 0; ; offset += 200) {
      const page = await $fetch<{ total: number, cards: SearchHit[] }>('/api/search/cards', { query: { boardId, limit: 200, offset } })
      hits.push(...page.cards)
      if (offset + 200 >= page.total) break
    }
    const grouped: Record<number, BoardCard[]> = {}
    for (const hit of hits) if (hit.parentId) (grouped[hit.parentId] ??= []).push(toListCard(hit))
    children.value = grouped
  } catch {
    toast.add({ title: 'Falha ao carregar os cards filhos', color: 'error' })
  } finally {
    loadingChildren.value = false
  }
}

onMounted(loadChildren)

function toggleExpanded(parent: BoardCard) {
  const next = new Set(expanded.value)
  if (next.has(parent.id)) next.delete(parent.id)
  else next.add(parent.id)
  expanded.value = next
}

const parentsWithChildren = computed(() => store.columns.flatMap(c => c.cards).filter(c => c.childCount > 0))
const allExpanded = computed(() => parentsWithChildren.value.length > 0 && parentsWithChildren.value.every(c => expanded.value.has(c.id)))

function toggleExpandAll() {
  expanded.value = allExpanded.value ? new Set() : new Set(parentsWithChildren.value.map(p => p.id))
}

const remoteTick = useRemoteChangeTick()
watch(remoteTick, () => {
  loadChildren()
  loadRunning()
})

const listing = computed(() => {
  const rows: BoardCard[] = []
  // parents shown only because a child matches the filters: kept as dimmed context
  const context = new Set<number>()
  for (const parent of sortCards(store.columns.flatMap(c => c.cards))) {
    const kids = sortCards((children.value[parent.id] ?? []).filter(props.filter))
    const parentMatches = props.filter(parent)
    if (!parentMatches && !kids.length) continue
    if (!parentMatches) context.add(parent.id)
    rows.push(parent)
    // a parent shown only as context always shows the children that matched
    if (expanded.value.has(parent.id) || !parentMatches) rows.push(...kids)
  }
  return { rows, context }
})

const rows = computed(() => listing.value.rows)

// the filter bar's "N de M cards" counts children too while the list shows them
watchEffect(() => {
  const all = [...store.columns.flatMap(c => c.cards), ...Object.values(children.value).flat()]
  emit('counts', { shown: all.filter(props.filter).length, total: all.length })
})

// --- selection
const selected = ref<Set<number>>(new Set())
watch(rows, (list) => {
  const visible = new Set(list.map(c => c.id))
  const kept = [...selected.value].filter(id => visible.has(id))
  if (kept.length !== selected.value.size) selected.value = new Set(kept)
})

const allSelected = computed(() => rows.value.length > 0 && rows.value.every(c => selected.value.has(c.id)))
const someSelected = computed(() => selected.value.size > 0 && !allSelected.value)

function toggleAll(value: boolean) {
  selected.value = value ? new Set(rows.value.map(c => c.id)) : new Set()
}

function toggleOne(id: number, value: boolean) {
  const next = new Set(selected.value)
  if (value) next.add(id)
  else next.delete(id)
  selected.value = next
}

// --- inline edits
function reportMove(result: { failures: { cardId: number, reason: string }[], warnings?: { cardId: number, message: string }[] }) {
  for (const failure of result.failures) toast.add({ title: `#${failure.cardId}: ${failure.reason}`, color: 'error' })
  for (const warning of result.warnings ?? []) toast.add({ title: warning.message, color: 'warning' })
}

/** Moves go through the board store (it reloads the board), then the loaded children are refetched. */
async function moveCards(ids: number[], columnId: number) {
  const result = await store.moveCards(ids, columnId)
  if (ids.some(id => childParent.value.has(id))) await loadChildren()
  return result
}

async function updateFields(card: BoardCard, patch: { priority?: CardPriority | null, dueDate?: string | null, archived?: boolean }) {
  if (!isChild(card)) return store.updateCardFields(card.id, patch)
  await $fetch(`/api/cards/${card.id}`, { method: 'PATCH', body: patch })
  Object.assign(card, patch)
  if (patch.archived) {
    const parentId = childParent.value.get(card.id)!
    children.value = { ...children.value, [parentId]: children.value[parentId]!.filter(c => c.id !== card.id) }
    // the parent's child counters changed
    store.patchCards([parentId])
  }
}

async function addTag(card: BoardCard, tag: BoardTag) {
  if (!isChild(card)) return store.addCardTag(card.id, tag)
  if (card.tags.some(t => t.id === tag.id)) return
  await $fetch(`/api/cards/${card.id}/tags`, { method: 'POST', body: { tagId: tag.id } })
  card.tags.push(tag)
}

async function removeTag(card: BoardCard, tagId: number) {
  if (!isChild(card)) return store.removeCardTag(card.id, tagId)
  await $fetch(`/api/cards/${card.id}/tags/${tagId}`, { method: 'DELETE' })
  card.tags = card.tags.filter(t => t.id !== tagId)
}

async function changeStatus(card: BoardCard, columnId: number) {
  if (card.columnId === columnId) return
  if (!(await confirmBlockedMove({ cardId: card.id, blockedBy: card.blockedBy, fromColumnId: card.columnId, toColumnId: columnId }))) return
  try {
    reportMove(await moveCards([card.id], columnId))
  } catch {
    toast.add({ title: 'Falha ao mudar o status', color: 'error' })
  }
}

async function changePriority(card: BoardCard, priority: CardPriority | null) {
  if (card.priority === priority) return
  await updateFields(card, { priority })
}

async function changeDue(card: BoardCard, dueDate: string | null) {
  if (toDateInput(card.dueDate) === toDateInput(dueDate)) return
  await updateFields(card, { dueDate })
}

async function toggleTag(card: BoardCard, tag: BoardTag) {
  if (card.tags.some(t => t.id === tag.id)) await removeTag(card, tag.id)
  else await addTag(card, tag)
}

function priorityItems(card: BoardCard) {
  return [
    ...[...CARD_PRIORITIES].reverse().map(value => ({
      label: CARD_PRIORITY_LABELS[value],
      type: 'checkbox' as const,
      checked: card.priority === value,
      onSelect: () => changePriority(card, value)
    })),
    { label: 'Sem prioridade', type: 'checkbox' as const, checked: !card.priority, onSelect: () => changePriority(card, null) }
  ]
}

function statusItems(card: BoardCard) {
  return store.columns.map(column => ({
    label: column.name,
    type: 'checkbox' as const,
    checked: card.columnId === column.id,
    onSelect: () => changeStatus(card, column.id)
  }))
}

function tagItems(card: BoardCard) {
  return props.tags.map(tag => ({
    label: tag.name,
    type: 'checkbox' as const,
    checked: card.tags.some(t => t.id === tag.id),
    onSelect: (event: Event) => {
      event.preventDefault()
      toggleTag(card, tag)
    }
  }))
}

// --- bulk actions
const busy = ref(false)
const selectedCards = computed(() => rows.value.filter(c => selected.value.has(c.id)))

async function bulk(action: () => Promise<void>) {
  busy.value = true
  try {
    await action()
  } catch {
    toast.add({ title: 'Falha na ação em massa', color: 'error' })
  } finally {
    busy.value = false
  }
}

const bulkMoveItems = computed(() => store.columns.map(column => ({
  label: column.name,
  onSelect: () => bulk(async () => {
    const ids = selectedCards.value.filter(c => c.columnId !== column.id).map(c => c.id)
    reportMove(await moveCards(ids, column.id))
  })
})))

const bulkTagItems = computed(() => props.tags.map(tag => ({
  label: tag.name,
  onSelect: () => bulk(async () => {
    await Promise.all(selectedCards.value.map(card => addTag(card, tag)))
  })
})))

async function bulkArchive() {
  const count = selected.value.size
  const ok = await confirm({
    title: `Arquivar ${count} card(s)?`,
    description: 'Cards arquivados saem do board e podem ser restaurados em "Arquivados".',
    confirmLabel: 'Arquivar'
  })
  if (!ok) return
  await bulk(async () => {
    const cards = selectedCards.value
    const ids = cards.map(c => c.id)
    await Promise.all(cards.map(card => updateFields(card, { archived: true })))
    selected.value = new Set()
    toast.add({ title: `${ids.length} card(s) arquivado(s)`, color: 'success' })
  })
}

const sortHeaders: { key: SortKey, label: string, class: string }[] = [
  { key: 'id', label: '#', class: 'w-16' },
  { key: 'title', label: 'Título', class: 'min-w-64' },
  { key: 'status', label: 'Status', class: 'w-40' },
  { key: 'priority', label: 'Prioridade', class: 'w-32' },
  { key: 'due', label: 'Prazo', class: 'w-36' }
]
</script>

<template>
  <div class="flex-1 min-h-0 flex flex-col bg-muted/40">
    <div
      v-if="selected.size"
      class="shrink-0 flex items-center gap-2 flex-wrap px-4 sm:px-8 py-2 border-b border-default bg-elevated/60"
    >
      <span class="text-[12.5px] font-bold">{{ selected.size }} selecionado(s)</span>
      <UDropdownMenu :items="bulkMoveItems">
        <UButton
          label="Mover para"
          icon="i-lucide-arrow-right-left"
          size="xs"
          color="neutral"
          variant="outline"
          :loading="busy"
        />
      </UDropdownMenu>
      <UDropdownMenu
        :items="bulkTagItems"
        :disabled="!tags.length"
      >
        <UButton
          label="Adicionar tag"
          icon="i-lucide-tag"
          size="xs"
          color="neutral"
          variant="outline"
          :disabled="!tags.length"
        />
      </UDropdownMenu>
      <UButton
        label="Arquivar"
        icon="i-lucide-archive"
        size="xs"
        color="neutral"
        variant="outline"
        :loading="busy"
        @click="bulkArchive"
      />
      <UButton
        label="Limpar seleção"
        size="xs"
        color="neutral"
        variant="ghost"
        @click="selected = new Set()"
      />
    </div>

    <div class="flex-1 min-h-0 overflow-auto px-4 sm:px-8 py-4 flex flex-col gap-2">
      <div
        v-if="parentsWithChildren.length"
        class="flex justify-end"
      >
        <UButton
          :label="allExpanded ? 'Recolher filhos' : 'Expandir todos os filhos'"
          :loading="loadingChildren"
          :icon="allExpanded ? 'i-lucide-chevrons-down-up' : 'i-lucide-chevrons-up-down'"
          size="xs"
          color="neutral"
          variant="ghost"
          @click="toggleExpandAll"
        />
      </div>
      <table class="w-full text-[13px] border-separate border-spacing-0 bg-default border border-default rounded-lg">
        <thead class="sticky top-0 z-10 bg-default">
          <tr>
            <th class="w-10 px-3 py-2 border-b border-default">
              <UCheckbox
                :model-value="someSelected ? 'indeterminate' : allSelected"
                aria-label="Selecionar todos"
                @update:model-value="toggleAll(!!$event && $event !== 'indeterminate')"
              />
            </th>
            <th
              v-for="header in sortHeaders"
              :key="header.key"
              class="px-3 py-2 border-b border-default text-left text-[11px] font-extrabold uppercase tracking-wide text-muted"
              :class="header.class"
            >
              <button
                class="inline-flex items-center gap-1 uppercase tracking-wide hover:text-default"
                @click="setSort(header.key)"
              >
                {{ header.label }}
                <UIcon
                  v-if="sortKey === header.key"
                  :name="sortDir === 1 ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'"
                  class="size-3"
                />
              </button>
            </th>
            <th class="px-3 py-2 border-b border-default text-left text-[11px] font-extrabold uppercase tracking-wide text-muted w-28">
              Timer
            </th>
            <th class="px-3 py-2 border-b border-default text-left text-[11px] font-extrabold uppercase tracking-wide text-muted min-w-48">
              Tags
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="card in rows"
            :key="card.id"
            class="hover:bg-elevated/50"
            :class="[
              selected.has(card.id) ? 'bg-primary/5' : isChild(card) ? 'bg-muted/30' : '',
              listing.context.has(card.id) ? 'opacity-55' : ''
            ]"
          >
            <td class="px-3 py-1.5 border-b border-default">
              <UCheckbox
                :model-value="selected.has(card.id)"
                :aria-label="`Selecionar #${card.id}`"
                @update:model-value="toggleOne(card.id, !!$event)"
              />
            </td>
            <td class="px-3 py-1.5 border-b border-default font-mono text-[11.5px] text-muted">
              {{ card.id }}
            </td>
            <td
              class="px-3 py-1.5 border-b border-default"
              :class="isChild(card) ? 'ps-10' : ''"
            >
              <div class="flex items-center gap-1">
                <button
                  v-if="!isChild(card) && card.childCount > 0"
                  type="button"
                  class="shrink-0 -ms-1 rounded p-0.5 text-muted hover:text-default hover:bg-elevated"
                  :aria-label="expanded.has(card.id) ? `Recolher filhos de #${card.id}` : `Expandir filhos de #${card.id}`"
                  :aria-expanded="expanded.has(card.id)"
                  @click="toggleExpanded(card)"
                >
                  <UIcon
                    :name="expanded.has(card.id) || listing.context.has(card.id) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                    class="size-3.5"
                  />
                </button>
                <span
                  v-else-if="!isChild(card)"
                  class="w-4.5 shrink-0"
                />
                <UIcon
                  v-if="isChild(card)"
                  name="i-lucide-corner-down-right"
                  class="size-3.5 text-dimmed shrink-0"
                />
                <button
                  class="text-left hover:text-primary flex items-center gap-1.5"
                  :class="isChild(card) ? 'font-medium' : 'font-semibold'"
                  @click="emit('open', card.id)"
                >
                  <UIcon
                    v-if="card.blockedBy.length"
                    name="i-lucide-octagon-x"
                    class="size-3.5 text-error shrink-0"
                    :title="`Bloqueado por ${card.blockedBy.map(id => `#${id}`).join(', ')}`"
                  />
                  {{ card.title }}
                </button>
                <span
                  v-if="!isChild(card) && card.childCount > 0"
                  class="text-[11px] text-muted shrink-0 flex items-center gap-0.5"
                  :title="`${card.childCount} card(s) filho(s)`"
                >
                  <UIcon
                    name="i-lucide-git-branch"
                    class="size-3"
                  />{{ card.childCount }}
                </span>
              </div>
            </td>
            <td class="px-3 py-1.5 border-b border-default">
              <UDropdownMenu :items="statusItems(card)">
                <button
                  class="inline-flex whitespace-nowrap items-center gap-1.5 text-[11.5px] font-bold rounded-md px-1.5 py-0.5 hover:opacity-80"
                  :style="{ backgroundColor: `${columnById.get(card.columnId)?.color ?? '#888888'}26`, color: columnById.get(card.columnId)?.color }"
                >
                  <span
                    class="size-1.5 rounded-full"
                    :style="{ backgroundColor: columnById.get(card.columnId)?.color }"
                  />
                  {{ columnById.get(card.columnId)?.name }}
                </button>
              </UDropdownMenu>
            </td>
            <td class="px-3 py-1.5 border-b border-default">
              <UDropdownMenu :items="priorityItems(card)">
                <button
                  class="inline-flex whitespace-nowrap items-center gap-1 text-[11.5px] font-bold rounded-md px-1.5 py-0.5 hover:opacity-80"
                  :class="card.priority ? '' : 'text-muted'"
                  :style="card.priority ? { background: `${CARD_PRIORITY_COLORS[card.priority]}1a`, color: CARD_PRIORITY_COLORS[card.priority] } : undefined"
                >
                  <UIcon
                    :name="card.priority === 'urgent' ? 'i-lucide-flame' : 'i-lucide-flag'"
                    class="size-3"
                  />
                  {{ card.priority ? CARD_PRIORITY_LABELS[card.priority] : '—' }}
                </button>
              </UDropdownMenu>
            </td>
            <td class="px-3 py-1.5 border-b border-default">
              <DatePicker
                :model-value="card.dueDate"
                @update:model-value="changeDue(card, $event)"
              >
                <button
                  type="button"
                  class="inline-flex whitespace-nowrap items-center gap-1 text-[12px] rounded-md px-1.5 py-0.5 hover:bg-elevated"
                  :class="dueStatus(card.dueDate, columnById.get(card.columnId)?.category === 'done') ? DUE_STATUS_CLASSES[dueStatus(card.dueDate, columnById.get(card.columnId)?.category === 'done')!] : card.dueDate ? '' : 'text-muted'"
                  :aria-label="`Prazo de #${card.id}`"
                >
                  <UIcon
                    name="i-lucide-calendar"
                    class="size-3"
                  />
                  {{ card.dueDate ? formatDueDate(card.dueDate) : '—' }}
                </button>
              </DatePicker>
            </td>
            <td class="px-3 py-1.5 border-b border-default text-[12px]">
              <RunningTimer
                v-if="rowTimer(card)"
                :started-at="rowTimer(card)!.startedAt"
                :from-child="rowTimer(card)!.fromChild"
              />
              <span
                v-else
                class="text-muted"
              >—</span>
            </td>
            <td class="px-3 py-1.5 border-b border-default">
              <UDropdownMenu
                :items="tagItems(card)"
                :disabled="!tags.length"
              >
                <button class="flex items-center gap-1 flex-wrap min-h-6 text-left">
                  <span
                    v-for="tag in card.tags"
                    :key="tag.id"
                    class="text-[11px] font-bold px-1.5 py-0.5 rounded-md"
                    :style="{ background: `${tag.color}1a`, color: tag.color }"
                  >{{ tag.name }}</span>
                  <span
                    v-if="!card.tags.length"
                    class="text-muted text-[12px]"
                  >—</span>
                </button>
              </UDropdownMenu>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td
              colspan="8"
              class="px-3 py-10 text-center text-muted"
            >
              Nenhum card corresponde aos filtros.
            </td>
          </tr>
          <tr v-if="creating">
            <td class="px-3 py-1.5" />
            <td class="px-3 py-1.5 font-mono text-[11.5px] text-dimmed">
              novo
            </td>
            <td
              colspan="2"
              class="px-3 py-1.5"
            >
              <form
                class="flex items-center gap-2"
                @submit.prevent="submitNew"
              >
                <UInput
                  ref="newTitleInput"
                  v-model="newTitle"
                  placeholder="Título do card"
                  size="sm"
                  class="flex-1"
                  :disabled="savingNew"
                  @keydown.esc="cancelCreating"
                />
                <UDropdownMenu :items="newColumnItems">
                  <button
                    type="button"
                    class="inline-flex whitespace-nowrap items-center gap-1.5 text-[11.5px] font-bold rounded-md px-1.5 py-0.5 hover:opacity-80 shrink-0"
                    :style="{ backgroundColor: `${newColumn?.color ?? '#888888'}26`, color: newColumn?.color }"
                    aria-label="Coluna do novo card"
                  >
                    <span
                      class="size-1.5 rounded-full"
                      :style="{ backgroundColor: newColumn?.color }"
                    />
                    {{ newColumn?.name }}
                  </button>
                </UDropdownMenu>
                <UButton
                  type="submit"
                  label="Criar"
                  size="xs"
                  :loading="savingNew"
                  :disabled="!newTitle.trim()"
                />
                <UButton
                  icon="i-lucide-x"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  aria-label="Cancelar"
                  @click="cancelCreating"
                />
              </form>
            </td>
            <td colspan="4" />
          </tr>
        </tbody>
      </table>
      <div>
        <UButton
          v-if="!creating && store.columns.length"
          label="Novo card"
          icon="i-lucide-plus"
          size="xs"
          color="neutral"
          variant="ghost"
          @click="startCreating"
        />
      </div>
    </div>
  </div>
</template>
