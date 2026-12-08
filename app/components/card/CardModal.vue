<script setup lang="ts">
import type { UploadImgCallBack } from 'md-editor-v3'
import type { CardPriority } from '#shared/utils/workflow'

const props = defineProps<{ cardId: number | null, boardId: number }>()
const emit = defineEmits<{ close: [] }>()

const { refresh: refreshAdoConnection } = useAdoConnection()
refreshAdoConnection()

const boardIdRef = toRef(props, 'boardId')

// local stack of card ids for pushing into a subtask card's own detail without
// touching the route — the root entry mirrors props.cardId, deeper entries are
// pure client-side navigation ("substitui o conteúdo" style, no nested modals)
const stack = ref<number[]>([])
watch(() => props.cardId, (id) => {
  stack.value = id !== null ? [id] : []
}, { immediate: true })

const activeCardId = computed(() => stack.value.length ? stack.value[stack.value.length - 1]! : null)

// Edits made here don't come back over SSE (own client id), so when the modal closes, refetch
// just the cards it showed instead of the whole board.
const visitedIds = new Set<number>()
watch(activeCardId, (id) => {
  if (id !== null) visitedIds.add(id)
}, { immediate: true })
watch(() => props.cardId, (id, previous) => {
  if (previous === null || previous === undefined) return
  const ids = [...visitedIds].filter(v => v !== id)
  visitedIds.clear()
  if (id !== null) visitedIds.add(id)
  if (ids.length) useBoardStore().patchCards(ids).catch(() => useBoardStore().loadBoard(props.boardId))
})

function goBack() {
  stack.value.pop()
}
function openChild(id: number) {
  // preserves whatever view (fullscreen or windowed) the modal is already in
  stack.value.push(id)
}

const {
  card,
  pending: cardPending,
  loadError,
  refresh: refreshCard,
  saveDescription,
  addComment,
  removeComment,
  publishComment,
  addSubtask,
  toggleSubtask,
  renameSubtask,
  removeSubtask,
  addTag,
  removeTag,
  setArchived,
  setPriority,
  setDueDate,
  editComment,
  reorderSubtasks,
  addDependency,
  removeDependency,
  addChildCard,
  saveTitle,
  uploadMedia
} = useCard(activeCardId)

const boardStore = useBoardStore()
const currentColumn = computed(() => {
  const id = card.value?.columnId
  return id ? boardStore.columns.find(c => c.id === id) ?? null : null
})

const confirmBlockedMove = useBlockedMoveConfirm()

async function handleMove(cardId: number, columnId: number) {
  // The open card's blockers are known here; for child cards the server's warning comes back as a toast.
  if (card.value?.id === cardId) {
    const blockedBy = card.value.dependencies.blockedBy.filter(b => b.open).map(b => b.id)
    if (!(await confirmBlockedMove({ cardId, blockedBy, fromColumnId: card.value.columnId, toColumnId: columnId }))) return
  }
  try {
    const result = await boardStore.moveCard(cardId, columnId)
    const failure = result.failures[0]
    if (failure) toast.add({ title: failure.reason, color: 'error' })
    const warning = result.warnings?.find(w => w.cardId === cardId)
    if (warning && card.value?.id !== cardId) toast.add({ title: warning.message, color: 'warning' })
  } catch {
    toast.add({ title: 'Falha ao mudar o status', color: 'error' })
  }
  await Promise.all([refreshCard(false), refreshActivity()])
}

const { tags: boardTags, createTag } = useBoardTags(boardIdRef)
const { entries: activityEntries, refresh: refreshActivity } = useActivity(activeCardId)

async function handlePriority(priority: CardPriority | null) {
  if (!card.value || card.value.priority === priority) return
  await setPriority(priority)
  await refreshActivity()
}

async function handleDueDate(next: string | null) {
  if (!card.value) return
  if (toDateInput(card.value.dueDate) === toDateInput(next)) return
  await setDueDate(next)
  await refreshActivity()
}

async function handleAddDependency(blockerId: number) {
  try {
    await addDependency(blockerId)
    await refreshActivity()
  } catch (error) {
    toast.add({ title: (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Falha ao adicionar bloqueador', color: 'error' })
  }
}

async function handleRemoveDependency(blockerId: number) {
  await removeDependency(blockerId)
  await refreshActivity()
}

async function handleToggleArchive() {
  if (!card.value) return
  await setArchived(!card.value.archived)
  await refreshActivity()
  if (card.value.archived) emit('close')
}

const open = computed({
  get: () => props.cardId !== null,
  set: (value) => { if (!value) emit('close') }
})

const fullscreen = ref(false)
watch(() => props.cardId, () => {
  fullscreen.value = false
})

async function handleTitle(title: string) {
  await saveTitle(title)
  await refreshActivity()
}

async function handleAddChildCard(title: string) {
  await addChildCard(title)
  await refreshActivity()
}

const remoteTick = useRemoteChangeTick()
watch(remoteTick, async () => {
  if (!props.cardId) return
  await Promise.all([refreshCard(false), refreshActivity()])
})

async function handleAddTag(tag: Parameters<typeof addTag>[0]) {
  await addTag(tag)
  await refreshActivity()
}

async function handleRemoveTag(tagId: number) {
  await removeTag(tagId)
  await refreshActivity()
}

async function handleCreateTag(input: { name: string, color: string }) {
  const tag = await createTag(input)
  if (tag) await handleAddTag(tag)
}

async function handleAddSubtask(title: string) {
  await addSubtask(title)
  await refreshActivity()
}

async function handleToggleSubtask(id: number, completed: boolean) {
  await toggleSubtask(id, completed)
  await refreshActivity()
}

async function handleRemoveSubtask(id: number) {
  await removeSubtask(id)
  await refreshActivity()
}

async function handleRenameSubtask(id: number, title: string) {
  await renameSubtask(id, title)
  await refreshActivity()
}

async function handleReorderSubtasks(ids: number[]) {
  try {
    await reorderSubtasks(ids)
  } catch {
    toast.add({ title: 'Falha ao reordenar o checklist', color: 'error' })
    await refreshCard(false)
  }
}

const toast = useToast()
const lightbox = useTemplateRef('lightbox')

function onMarkdownClick(event: MouseEvent) {
  const target = event.target as HTMLElement
  // `#123` links: open the card right here (same modal, with Back) instead of reloading the page.
  const cardRef = target.closest<HTMLAnchorElement>('a.card-ref')
  if (cardRef && !event.metaKey && !event.ctrlKey) {
    const id = Number(cardRef.getAttribute('href')?.split('/').pop())
    if (Number.isSafeInteger(id) && id > 0) {
      event.preventDefault()
      if (id !== activeCardId.value) openChild(id)
    }
    return
  }
  if (target.tagName === 'IMG' && target.closest('.md-editor-preview')) {
    lightbox.value?.open((target as HTMLImageElement).src)
  }
}

async function handleUploadImg(files: File[], callback: UploadImgCallBack) {
  try {
    callback(await uploadMedia(files))
  } catch (error) {
    const message = (error as { statusMessage?: string }).statusMessage
    toast.add({ title: message ?? 'Falha ao enviar o arquivo', color: 'error' })
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :fullscreen="fullscreen"
    :ui="{ content: fullscreen ? '' : 'sm:max-w-4xl lg:max-w-6xl' }"
  >
    <template #content="{ close }">
      <NuxtErrorBoundary>
        <template #error="{ clearError }">
          <UEmpty
            icon="i-lucide-triangle-alert"
            title="Não foi possível exibir este card"
            description="Ocorreu um erro ao renderizar o card. O restante do board continua funcionando."
            :actions="[
              { label: 'Tentar de novo', icon: 'i-lucide-rotate-cw', onClick: () => { clearError(); refreshCard() } },
              { label: 'Fechar', color: 'neutral', variant: 'outline', onClick: close }
            ]"
            class="py-12"
          />
        </template>
        <UEmpty
          v-if="!card && loadError"
          :icon="loadError === 404 ? 'i-lucide-search-x' : 'i-lucide-triangle-alert'"
          :title="loadError === 404 ? 'Card não encontrado' : 'Falha ao carregar o card'"
          :description="loadError === 404 ? 'Ele pode ter sido excluído ou o link está desatualizado.' : 'Tente de novo em instantes.'"
          :actions="[
            ...(loadError === 404 ? [] : [{ label: 'Tentar de novo', icon: 'i-lucide-rotate-cw', loading: cardPending, onClick: () => refreshCard() }]),
            { label: 'Fechar', color: 'neutral' as const, variant: 'outline' as const, onClick: close }
          ]"
          class="py-12"
        />
        <div
          v-else-if="card"
          class="flex flex-col flex-1 min-h-0"
        >
          <CardModalHeader
            :card="card"
            :can-go-back="stack.length > 1"
            :current-column="currentColumn"
            :fullscreen="fullscreen"
            @back="goBack"
            @move="handleMove(card.id, $event)"
            @priority="handlePriority"
            @due-date="handleDueDate"
            @title="handleTitle"
            @toggle-archive="handleToggleArchive"
            @toggle-fullscreen="fullscreen = !fullscreen"
            @close="close"
          />

          <div
            class="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)] lg:gap-9 px-4 sm:px-6 py-4 sm:py-5"
            @click="onMarkdownClick"
          >
            <div class="flex flex-col gap-8 lg:contents">
              <div class="flex flex-col gap-8 lg:col-span-2 lg:min-w-0 lg:min-h-0 lg:h-full lg:overflow-y-auto lg:pr-2 lg:pb-2">
                <CardDescription
                  :card="card"
                  :upload-img="handleUploadImg"
                  :save="saveDescription"
                  @saved="refreshActivity"
                />

                <SubtaskList
                  :subtasks="card.subtasks"
                  @add="handleAddSubtask"
                  @toggle="handleToggleSubtask"
                  @remove="handleRemoveSubtask"
                  @rename="handleRenameSubtask"
                  @reorder="handleReorderSubtasks"
                />

                <CardComments
                  :card="card"
                  :upload-img="handleUploadImg"
                  :actions="{ add: addComment, edit: editComment, remove: removeComment, publish: publishComment }"
                  @changed="refreshActivity"
                />
              </div>

              <div class="flex flex-col gap-8 lg:col-span-1 lg:min-h-0 lg:h-full lg:overflow-y-auto lg:pr-2 lg:pb-2">
                <TagPicker
                  :assigned-tags="card.tags"
                  :board-tags="boardTags"
                  @add="handleAddTag"
                  @remove="handleRemoveTag"
                  @create="handleCreateTag"
                />

                <TimeTracker
                  :card-id="activeCardId"
                  :card-title="card.title"
                  :ado="card.ado"
                  :subtask-time="card.subtaskTime"
                  @changed="refreshActivity"
                />

                <DependencyList
                  :card-id="card.id"
                  :dependencies="card.dependencies"
                  @add="handleAddDependency"
                  @remove="handleRemoveDependency"
                  @open="openChild"
                />

                <ChildTaskList
                  :children="card.children"
                  @add="handleAddChildCard"
                  @open="openChild"
                  @move="handleMove"
                />

                <ActivityFeed :entries="activityEntries" />
              </div>
            </div>
          </div>
        </div>
      </NuxtErrorBoundary>
    </template>
  </UModal>
  <ImageLightbox ref="lightbox" />
</template>
