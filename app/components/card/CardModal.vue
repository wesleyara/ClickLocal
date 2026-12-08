<script setup lang="ts">
import DOMPurify from 'dompurify'
import type { UploadImgCallBack } from 'md-editor-v3'
import { MarkdownView } from '~/lib/markdown-editor'
import { CARD_PRIORITIES, CARD_PRIORITY_COLORS, CARD_PRIORITY_LABELS, type CardPriority } from '#shared/utils/workflow'

const colorMode = useColorMode()
const { preferences: editorPreferences } = useEditorPreferences()

const props = defineProps<{ cardId: number | null, boardId: number }>()
const emit = defineEmits<{ close: [] }>()

const { refresh: refreshAdoConnection, workItemUrl } = useAdoConnection()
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
  addDependency,
  removeDependency,
  addChildCard,
  saveTitle,
  uploadMedia
} = useCard(activeCardId)

const sanitizedAdoDescription = computed(() => {
  const html = card.value?.ado?.descriptionHtml
  return html ? DOMPurify.sanitize(html) : ''
})

const parentBreadcrumbUrl = computed(() => {
  const ado = card.value?.ado
  if (!ado?.parentAdoId) return null
  return workItemUrl(ado.project, ado.parentAdoId)
})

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

const priorityItems = computed(() => [
  ...[...CARD_PRIORITIES].reverse().map(value => ({
    label: CARD_PRIORITY_LABELS[value],
    type: 'checkbox' as const,
    checked: card.value?.priority === value,
    onSelect: () => handlePriority(value)
  })),
  { label: 'Sem prioridade', type: 'checkbox' as const, checked: !card.value?.priority, onSelect: () => handlePriority(null) }
])

async function handlePriority(priority: CardPriority | null) {
  if (!card.value || card.value.priority === priority) return
  await setPriority(priority)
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

async function handleAddChildCard(title: string) {
  await addChildCard(title)
  await refreshActivity()
}

const descriptionDraft = ref('')
const savingDescription = ref(false)
const descriptionDirty = ref(false)

watch(() => card.value?.id, () => {
  descriptionDraft.value = card.value?.description ?? ''
  descriptionDirty.value = false
  editingTitle.value = false
})

// Remote change (other tab, MCP, sync): refetch the open card without clobbering unsaved edits.
const remoteTick = useRemoteChangeTick()
watch(remoteTick, async () => {
  if (!props.cardId || savingDescription.value) return
  await Promise.all([refreshCard(false), refreshActivity()])
})

watch(() => card.value?.description, (description) => {
  if (!descriptionDirty.value) descriptionDraft.value = description ?? ''
})

function onDescriptionChange(value: string) {
  descriptionDraft.value = value
  descriptionDirty.value = value !== (card.value?.description ?? '')
}

async function submitDescription() {
  if (!descriptionDirty.value) return
  savingDescription.value = true
  await saveDescription(descriptionDraft.value)
  descriptionDirty.value = false
  savingDescription.value = false
  await refreshActivity()
}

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

const editingTitle = ref(false)
const titleDraft = ref('')

function startEditTitle() {
  if (!card.value) return
  titleDraft.value = card.value.title
  editingTitle.value = true
}

async function submitTitle() {
  editingTitle.value = false
  const title = titleDraft.value.trim()
  if (!title || title === card.value?.title) return
  await saveTitle(title)
  await refreshActivity()
}

const toast = useToast()
const { confirm } = useConfirm()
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
    toast.add({ title: message ?? 'Failed to upload file', color: 'error' })
  }
}

const newComment = ref('')
const postingComment = ref(false)

async function submitComment() {
  if (!newComment.value.trim()) return
  postingComment.value = true
  try {
    await addComment(newComment.value)
    newComment.value = ''
    await refreshActivity()
  } finally {
    postingComment.value = false
  }
}

async function handlePublishComment(commentId: number, body: string) {
  const ok = await confirm({
    title: 'Publicar comentário no Azure DevOps?',
    description: body.length > 280 ? `${body.slice(0, 280)}…` : body,
    confirmLabel: 'Publicar'
  })
  if (!ok) return
  await publishComment(commentId)
  await refreshActivity()
}

interface AdoDiscussionComment {
  id: number
  text: string
  author: string
  createdDate: string
}

const commentsTab = ref<'local' | 'ado'>('local')
const adoDiscussion = ref<AdoDiscussionComment[]>([])
const loadingAdoDiscussion = ref(false)
const adoDiscussionError = ref<string | null>(null)

watch(() => card.value?.id, () => {
  commentsTab.value = 'local'
})

watch(commentsTab, async (tab) => {
  if (tab !== 'ado' || !activeCardId.value) return
  loadingAdoDiscussion.value = true
  adoDiscussionError.value = null
  try {
    adoDiscussion.value = await $fetch<AdoDiscussionComment[]>(`/api/cards/${activeCardId.value}/ado-discussion`)
  } catch (error) {
    adoDiscussionError.value = (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Falha ao carregar a Discussion do Azure DevOps'
  } finally {
    loadingAdoDiscussion.value = false
  }
})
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
          <div class="px-4 sm:px-6 py-4 sm:py-5 border-b border-default flex items-start justify-between gap-3">
            <div class="min-w-0">
              <button
                v-if="stack.length > 1"
                class="flex items-center gap-1 text-[12px] font-bold text-muted hover:text-default mb-1.5"
                @click="goBack"
              >
                <UIcon
                  name="i-lucide-chevron-left"
                  class="size-3.5"
                />
                Back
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
                <span class="text-[11px] font-bold font-mono text-muted">
                  #{{ card.id }}
                </span>
                <StatusPicker
                  v-if="currentColumn"
                  :column-id="currentColumn.id"
                  :name="currentColumn.name"
                  :color="currentColumn.color"
                  @select="handleMove(card.id, $event)"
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
                Archived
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
                @click="handleToggleArchive"
              >
                <span class="hidden sm:inline">{{ card.archived ? 'Unarchive' : 'Archive' }}</span>
              </UButton>
              <UButton
                :icon="fullscreen ? 'i-lucide-minimize-2' : 'i-lucide-maximize-2'"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="fullscreen = !fullscreen"
              />
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="close"
              />
            </div>
          </div>

          <div
            class="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-3 lg:grid-rows-[minmax(0,1fr)] lg:gap-9 px-4 sm:px-6 py-4 sm:py-5"
            @click="onMarkdownClick"
          >
            <div class="flex flex-col gap-8 lg:contents">
              <div class="flex flex-col gap-8 lg:col-span-2 lg:min-w-0 lg:min-h-0 lg:h-full lg:overflow-y-auto lg:pr-2 lg:pb-2">
                <div class="flex flex-col gap-2">
                  <div class="flex items-center justify-between">
                    <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">Description</span>
                    <UButton
                      v-if="!card.ado"
                      label="Salvar"
                      icon="i-lucide-check"
                      size="xs"
                      :color="descriptionDirty ? 'primary' : 'neutral'"
                      :variant="descriptionDirty ? 'soft' : 'ghost'"
                      :loading="savingDescription"
                      :disabled="!descriptionDirty"
                      class="disabled:opacity-40"
                      @click="submitDescription"
                    />
                  </div>
                  <div
                    v-if="card.ado"
                    class="border border-default rounded-lg p-3 text-[13px] leading-relaxed [&_a]:text-primary [&_a]:underline [&_img]:max-w-full [&_img]:rounded-md"
                    v-html="sanitizedAdoDescription || '<p class=\'text-muted\'>Sem descrição</p>'"
                  />
                  <MarkdownEditor
                    v-else
                    :model-value="descriptionDraft"
                    height="300px"
                    :on-upload-img="handleUploadImg"
                    @update:model-value="onDescriptionChange"
                  >
                    <template #actions>
                      <UButton
                        label="Salvar"
                        icon="i-lucide-check"
                        size="xs"
                        :color="descriptionDirty ? 'primary' : 'neutral'"
                        :variant="descriptionDirty ? 'soft' : 'ghost'"
                        :loading="savingDescription"
                        :disabled="!descriptionDirty"
                        class="disabled:opacity-40"
                        @click="submitDescription"
                      />
                    </template>
                  </MarkdownEditor>
                </div>

                <SubtaskList
                  :subtasks="card.subtasks"
                  @add="handleAddSubtask"
                  @toggle="handleToggleSubtask"
                  @remove="handleRemoveSubtask"
                  @rename="handleRenameSubtask"
                />

                <div class="flex flex-col gap-3">
                  <div
                    v-if="card.ado"
                    class="flex items-center gap-4 border-b border-default"
                  >
                    <button
                      class="text-[11.5px] font-extrabold uppercase tracking-wide pb-2 -mb-px border-b-2"
                      :class="commentsTab === 'local' ? 'text-default border-primary' : 'text-muted border-transparent'"
                      @click="commentsTab = 'local'"
                    >
                      Comments &middot; {{ card.comments.length }}
                    </button>
                    <button
                      class="text-[11.5px] font-extrabold uppercase tracking-wide pb-2 -mb-px border-b-2"
                      :class="commentsTab === 'ado' ? 'text-default border-primary' : 'text-muted border-transparent'"
                      @click="commentsTab = 'ado'"
                    >
                      Discussion (ADO)
                    </button>
                  </div>
                  <span
                    v-else
                    class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted"
                  >
                    Comments &middot; {{ card.comments.length }}
                  </span>

                  <template v-if="commentsTab === 'ado' && card.ado">
                    <p
                      v-if="loadingAdoDiscussion"
                      class="text-[12.5px] text-muted"
                    >
                      Carregando...
                    </p>
                    <p
                      v-else-if="adoDiscussionError"
                      class="text-[12.5px] text-error"
                    >
                      {{ adoDiscussionError }}
                    </p>
                    <p
                      v-else-if="adoDiscussion.length === 0"
                      class="text-[12.5px] text-muted"
                    >
                      Nenhum comentário no Azure DevOps.
                    </p>
                    <div
                      v-else
                      class="flex flex-col gap-4"
                    >
                      <div
                        v-for="discussionComment in adoDiscussion"
                        :key="discussionComment.id"
                        class="flex flex-col gap-1.5"
                      >
                        <span class="text-[11px] text-muted">
                          {{ discussionComment.author }} &middot; {{ new Date(discussionComment.createdDate).toLocaleString() }}
                        </span>
                        <div
                          class="text-[13px] leading-relaxed [&_a]:text-primary [&_a]:underline"
                          v-html="DOMPurify.sanitize(discussionComment.text)"
                        />
                      </div>
                    </div>
                  </template>

                  <template v-else>
                    <div class="flex flex-col gap-4">
                      <div
                        v-for="comment in card.comments"
                        :key="comment.id"
                        class="anim-in group flex flex-col gap-1.5"
                      >
                        <div class="flex items-center justify-between">
                          <span class="flex items-center gap-2 text-[11px] text-muted">
                            <AgentBadge :actor="comment.actor" />
                            {{ new Date(comment.createdAt).toLocaleString() }}
                            <span
                              v-if="comment.adoCommentId"
                              class="inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary/10 rounded-md px-1.5 py-0.5"
                            >
                              <UIcon
                                name="i-lucide-check"
                                class="size-2.5"
                              />
                              Publicado
                            </span>
                          </span>
                          <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                            <UButton
                              v-if="card.ado && !comment.adoCommentId"
                              label="Publicar no ADO"
                              size="xs"
                              color="neutral"
                              variant="ghost"
                              @click="handlePublishComment(comment.id, comment.body)"
                            />
                            <UButton
                              icon="i-lucide-trash-2"
                              size="xs"
                              color="neutral"
                              variant="ghost"
                              @click="removeComment(comment.id)"
                            />
                          </div>
                        </div>
                        <ClientOnly>
                          <MarkdownView
                            :model-value="comment.body"
                            language="pt-BR"
                            :preview-theme="editorPreferences.previewTheme"
                            :theme="colorMode.value === 'dark' ? 'dark' : 'light'"
                          />
                        </ClientOnly>
                      </div>
                    </div>

                    <MarkdownEditor
                      v-model="newComment"
                      height="160px"
                      :on-upload-img="handleUploadImg"
                    >
                      <template #actions>
                        <UButton
                          label="Comment"
                          size="xs"
                          :loading="postingComment"
                          :disabled="!newComment.trim()"
                          @click="submitComment"
                        />
                      </template>
                    </MarkdownEditor>
                    <UButton
                      label="Comment"
                      size="sm"
                      class="self-end"
                      :loading="postingComment"
                      :disabled="!newComment.trim()"
                      @click="submitComment"
                    />
                  </template>
                </div>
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
