<script setup lang="ts">
import { VueDraggable } from 'vue-draggable-plus'
import type { BoardCard } from '~/composables/useBoardStore'
import { FILTER_QUERY_KEYS, cardMatchesFilters, filtersFromQuery, filtersToQuery, type BoardFilterState } from '~/composables/useBoardFilters'

const route = useRoute()
const router = useRouter()
const boardId = Number(route.params.id)

const store = useBoardStore()
if (!Number.isSafeInteger(boardId) || boardId <= 0) {
  throw createError({ statusCode: 404, statusMessage: 'Board não encontrado', fatal: true })
}
try {
  await store.loadBoard(boardId)
} catch (error) {
  const statusCode = (error as { statusCode?: number }).statusCode ?? 500
  throw createError({ statusCode, statusMessage: statusCode === 404 ? 'Board não encontrado' : 'Falha ao carregar o board', fatal: true })
}

useBoardRealtime(boardId)
const dragging = useBoardDragging()

const boardIdRef = computed(() => boardId)
const { tags: boardTags } = useBoardTags(boardIdRef)
const { confirm } = useConfirm()
const { notifyTrashed } = useTrash()
const toast = useToast()

const editingBoardName = ref(false)
const boardNameDraft = ref('')

function startEditBoardName() {
  if (!store.board) return
  boardNameDraft.value = store.board.name
  editingBoardName.value = true
}

async function submitBoardName() {
  editingBoardName.value = false
  const name = boardNameDraft.value.trim()
  if (!name || name === store.board?.name) return
  await store.updateBoard({ name })
}

const { connection, refresh: refreshAdoConnection } = useAdoConnection()
await refreshAdoConnection()
const isAdoBoard = computed(() => connection.value?.boardId === boardId)
const syncing = ref(false)

async function handleSync() {
  syncing.value = true
  try {
    const result = await store.syncAdo()
    await refreshAdoConnection()
    toast.add({
      title: 'Sincronizado com o Azure DevOps',
      description: `${result.created} novo(s), ${result.updated} atualizado(s), ${result.moved} movido(s), ${result.archived} arquivado(s), ${result.unarchived} desarquivado(s)`,
      color: 'success'
    })
  } catch (error) {
    toast.add({ title: 'Falha ao sincronizar', description: (error as { data?: { statusMessage?: string } })?.data?.statusMessage, color: 'error' })
  } finally {
    syncing.value = false
  }
}

const openCardId = computed(() => {
  const raw = route.query.card
  return typeof raw === 'string' ? Number(raw) : null
})

function openCard(id: number) {
  router.push({ query: { ...route.query, card: id } })
}

function closeCard() {
  const { card: _card, ...rest } = route.query
  router.push({ query: rest })
  // the modal keeps the board's copy of the card in sync while it is open (see CardModal), so no reload here
}

const addingColumn = ref(false)
const newColumnName = ref('')

async function submitNewColumn() {
  const name = newColumnName.value.trim()
  if (!name) {
    addingColumn.value = false
    return
  }
  await store.createColumn(name)
  newColumnName.value = ''
  addingColumn.value = false
}

async function handleDeleteCard(id: number) {
  const ok = await confirm({
    title: 'Excluir este card?',
    description: 'O card vai para a lixeira junto com os cards filhos, e pode ser restaurado por 30 dias.',
    confirmLabel: 'Excluir card'
  })
  if (!ok) return
  const trashItemId = await store.deleteCard(id)
  notifyTrashed(trashItemId, 'Card', () => store.loadBoard(boardId))
}

async function handleDeleteColumn(id: number) {
  const ok = await confirm({
    title: 'Excluir esta coluna?',
    description: 'A coluna vai para a lixeira com todos os cards, e pode ser restaurada por 30 dias.',
    confirmLabel: 'Excluir coluna'
  })
  if (!ok) return
  const trashItemId = await store.deleteColumn(id)
  notifyTrashed(trashItemId, 'Coluna', () => store.loadBoard(boardId))
}

/** Only linked cards moving into a differently-mapped column need a heads-up before we touch ADO. */
async function confirmAdoMove(move: { cardId: number, fromColumnId: number, toColumnId: number }) {
  const card = store.columns.flatMap(c => c.cards).find(c => c.id === move.cardId)
  const targetColumn = store.columns.find(c => c.id === move.toColumnId)
  if (!card?.ado || !targetColumn?.adoStateCategory) return true
  if (card.ado.stateCategory === targetColumn.adoStateCategory) return true

  await refreshAdoConnection()
  const conn = connection.value
  const lines = [`#${card.ado.adoId} (${card.ado.project}): ${card.ado.state} → categoria "${targetColumn.adoStateCategory}"`]

  if (!conn || conn.writeMode === 'readonly') {
    lines.push('Conexão em modo Somente leitura: nada será enviado ao Azure DevOps e o card vai voltar.')
  } else if (!conn.writeAllowedProjects.includes(card.ado.project)) {
    lines.push(`Escrita não permitida no projeto "${card.ado.project}": o card vai voltar.`)
  } else if (conn.writeMode === 'dry-run') {
    lines.push('Modo Dry-run: nada será realmente enviado, apenas simulado.')
  }

  return confirm({
    title: `Mudar #${card.ado.adoId} no Azure DevOps?`,
    description: lines.join(' '),
    confirmLabel: 'Mover e atualizar'
  })
}

const confirmBlockedMove = useBlockedMoveConfirm()

async function handleCardsChanged(move: { cardId: number, fromColumnId: number, toColumnId: number } | undefined, columnIds: number[]) {
  const blockedBy = move ? store.columns.flatMap(c => c.cards).find(c => c.id === move.cardId)?.blockedBy ?? [] : []
  if (move && !(await confirmBlockedMove({ ...move, blockedBy }))) {
    await store.loadBoard(boardId)
    return
  }
  if (move && !(await confirmAdoMove(move))) {
    await store.loadBoard(boardId)
    return
  }

  const result = await store.persistCardOrder(columnIds)
  if (result?.failures.length) {
    toast.add({
      title: 'Falha ao atualizar o Azure DevOps',
      description: result.failures.map(f => f.reason).join(' — '),
      color: 'error'
    })
  }
}

// filters — client-side only, the underlying card arrays stay intact so
// drag-and-drop indices/positions are unaffected by hidden (filtered) cards.
// They live in the URL (?q=&p=&t=&due=&blocked=), so a reload or a shared link keeps them.
const filters = ref<BoardFilterState>(filtersFromQuery(route.query))

watch(filters, (value) => {
  const rest = Object.fromEntries(Object.entries(route.query).filter(([key]) => !FILTER_QUERY_KEYS.includes(key)))
  router.replace({ query: { ...rest, ...filtersToQuery(value) } })
})

watch(() => route.query, (query) => {
  const fromUrl = filtersFromQuery(query)
  if (JSON.stringify(fromUrl) !== JSON.stringify(filters.value)) filters.value = fromUrl
})

function isDone(card: BoardCard) {
  return store.columns.find(c => c.id === card.columnId)?.category === 'done'
}

function matchesFilter(card: BoardCard) {
  return cardMatchesFilters(card, filters.value, isDone)
}

const allCards = computed(() => store.columns.flatMap(c => c.cards))
// the list view also shows child cards, so it reports its own counts
const listCounts = ref<{ shown: number, total: number } | null>(null)
const filterCounts = computed(() => view.value === 'list' && listCounts.value
  ? listCounts.value
  : { shown: allCards.value.filter(matchesFilter).length, total: allCards.value.length })

type BoardView = 'kanban' | 'list' | 'calendar'
const VIEWS: { value: BoardView, label: string, icon: string }[] = [
  { value: 'kanban', label: 'Kanban', icon: 'i-lucide-square-kanban' },
  { value: 'list', label: 'Lista', icon: 'i-lucide-list' },
  { value: 'calendar', label: 'Calendário', icon: 'i-lucide-calendar-days' }
]
function isBoardView(value: unknown): value is BoardView {
  return value === 'kanban' || value === 'list' || value === 'calendar'
}

// Last view per board, in a cookie (not localStorage) so the server already renders it: opening the
// board from the home page or Cmd+K lands on the view used last, with no Kanban flash first.
const savedViews = useCookie<Record<string, BoardView>>('board-views', {
  default: () => ({}),
  maxAge: 60 * 60 * 24 * 365,
  sameSite: 'lax'
})

// An explicit ?view= (shared link) wins; otherwise the board's saved view.
const view = computed<BoardView>(() => {
  const raw = route.query.view
  if (isBoardView(raw)) return raw
  const saved = savedViews.value?.[boardId]
  return isBoardView(saved) ? saved : 'kanban'
})

function setView(value: BoardView) {
  savedViews.value = { ...savedViews.value, [boardId]: value }
  const { view: _view, ...rest } = route.query
  router.replace({ query: value === 'kanban' ? rest : { ...rest, view: value } })
}

// Remember this board (with its view and filters) for the header's "back to board" button.
const lastBoard = useLastBoard()
watch(
  () => [store.board?.name, route.query] as const,
  ([name, query]) => {
    if (!name) return
    const { card: _card, ...rest } = query
    const path = router.resolve({ path: `/boards/${boardId}`, query: rest }).fullPath
    const current = lastBoard.value
    if (current?.id === boardId && current.name === name && current.path === path) return
    lastBoard.value = { id: boardId, name, path }
  },
  { immediate: true }
)

const filterBar = useTemplateRef('filterBar')
const columnRefs = useTemplateRef('columnRefs')
const listView = useTemplateRef('listView')

defineShortcuts({
  '/': () => filterBar.value?.focusSearch(),
  'n': () => {
    if (view.value === 'kanban') columnRefs.value?.[0]?.startAddingCard()
    else if (view.value === 'list') listView.value?.startCreating()
  }
})
</script>

<template>
  <div
    v-if="store.board"
    class="flex flex-col h-[calc(100dvh-var(--ui-header-height))]"
  >
    <div class="shrink-0 flex flex-col gap-3 px-4 sm:px-8 py-3 sm:py-4 border-b border-default">
      <div class="flex items-center gap-3">
        <NuxtLink
          to="/"
          class="text-muted hover:text-default shrink-0"
        >
          <UIcon
            name="i-lucide-arrow-left"
            class="size-4"
          />
        </NuxtLink>
        <UInput
          v-if="editingBoardName"
          v-model="boardNameDraft"
          autofocus
          size="sm"
          :ui="{ base: 'text-[15px] font-bold tracking-tight' }"
          class="min-w-0"
          @keydown.enter="submitBoardName"
          @keydown.esc="editingBoardName = false"
          @blur="submitBoardName"
        />
        <span
          v-else
          class="text-[15px] font-bold tracking-tight truncate cursor-text hover:opacity-80"
          @click="startEditBoardName"
        >{{ store.board.name }}</span>

        <div class="ms-auto flex items-center gap-2 shrink-0">
          <template v-if="isAdoBoard">
            <span
              v-if="connection?.lastSyncedAt"
              class="hidden sm:inline text-[11.5px] text-muted"
            >
              Última sync: {{ new Date(connection.lastSyncedAt).toLocaleString() }}
            </span>
            <UButton
              icon="i-lucide-refresh-cw"
              color="primary"
              variant="soft"
              size="sm"
              :loading="syncing"
              @click="handleSync"
            >
              <span class="hidden sm:inline">Sincronizar</span>
            </UButton>
            <PushHoursDialog @pushed="store.loadBoard(boardId)" />
          </template>
          <SaveTemplateDialog
            :board-id="boardId"
            :default-name="store.board.name"
          />
          <ArchivedCardsDialog
            :board-id="boardId"
            @restored="store.loadBoard(boardId)"
          />

          <UInput
            v-if="addingColumn"
            v-model="newColumnName"
            autofocus
            placeholder="Nome da coluna"
            size="sm"
            class="w-[140px] sm:w-[180px]"
            @keydown.enter="submitNewColumn"
            @keydown.esc="addingColumn = false"
            @blur="submitNewColumn"
          />
          <UButton
            v-else
            icon="i-lucide-plus"
            color="primary"
            variant="soft"
            size="sm"
            @click="addingColumn = true"
          >
            <span class="hidden sm:inline">Adicionar coluna</span>
          </UButton>
        </div>
      </div>

      <div class="flex items-start gap-2 flex-wrap">
        <div
          class="flex items-center rounded-md border border-default p-0.5 shrink-0"
          role="tablist"
          aria-label="Visualização"
        >
          <button
            v-for="option in VIEWS"
            :key="option.value"
            role="tab"
            :aria-selected="view === option.value"
            class="flex items-center gap-1 text-[12px] font-semibold rounded px-2 py-1 transition-colors"
            :class="view === option.value ? 'bg-elevated text-default' : 'text-muted hover:text-default'"
            :title="option.label"
            @click="setView(option.value)"
          >
            <UIcon
              :name="option.icon"
              class="size-3.5"
            />
            <span class="hidden sm:inline">{{ option.label }}</span>
          </button>
        </div>
        <BoardFilters
          ref="filterBar"
          v-model="filters"
          :tags="boardTags"
          :shown="filterCounts.shown"
          :total="filterCounts.total"
        />
      </div>
    </div>

    <BoardListView
      v-if="view === 'list'"
      ref="listView"
      :filter="matchesFilter"
      :tags="boardTags"
      @open="openCard"
      @counts="listCounts = $event"
    />
    <BoardCalendarView
      v-else-if="view === 'calendar'"
      :filter="matchesFilter"
      @open="openCard"
    />
    <VueDraggable
      v-else
      v-model="store.columns"
      :group="{ name: 'columns' }"
      handle=".drag-handle"
      class="flex-1 min-h-0 flex gap-4 px-4 sm:px-8 py-4 sm:py-6 items-start overflow-x-auto snap-x snap-proximity bg-muted/40"
      @start="dragging = true"
      @end="dragging = false; store.persistColumnOrder()"
    >
      <BoardColumn
        v-for="column in store.columns"
        ref="columnRefs"
        :key="column.id"
        :column="column"
        :filter="matchesFilter"
        @delete-card="handleDeleteCard"
        @delete-column="handleDeleteColumn"
        @cards-changed="handleCardsChanged"
        @open-card="openCard"
      />
    </VueDraggable>

    <LazyCardModal
      :card-id="openCardId"
      :board-id="boardId"
      @close="closeCard"
    />
  </div>
</template>
