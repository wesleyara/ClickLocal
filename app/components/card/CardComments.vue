<script setup lang="ts">
import DOMPurify from 'dompurify'
import type { UploadImgCallBack } from 'md-editor-v3'
import { MarkdownView } from '~/lib/markdown-editor'
import type { CardDetail } from '~/composables/useCard'

export interface CardCommentActions {
  add: (body: string) => Promise<unknown>
  edit: (id: number, body: string) => Promise<unknown>
  remove: (id: number) => Promise<unknown>
  publish: (id: number) => Promise<unknown>
}

/** The card's comments (write, edit, delete, publish to ADO) and, on ADO cards, the work item's Discussion. */
const props = defineProps<{
  card: CardDetail
  uploadImg: (files: File[], callback: UploadImgCallBack) => void
  actions: CardCommentActions
}>()
const emit = defineEmits<{ changed: [] }>()

const colorMode = useColorMode()
const { preferences: editorPreferences } = useEditorPreferences()
const toast = useToast()
const { confirm } = useConfirm()

const newComment = ref('')
const postingComment = ref(false)

async function submitComment() {
  if (!newComment.value.trim()) return
  postingComment.value = true
  try {
    await props.actions.add(newComment.value)
    newComment.value = ''
    emit('changed')
  } finally {
    postingComment.value = false
  }
}

const editingCommentId = ref<number | null>(null)
const editCommentDraft = ref('')
const savingCommentEdit = ref(false)

function startEditComment(comment: { id: number, body: string }) {
  editingCommentId.value = comment.id
  editCommentDraft.value = comment.body
}

async function submitEditComment() {
  const id = editingCommentId.value
  const body = editCommentDraft.value.trim()
  if (id === null || !body) return
  savingCommentEdit.value = true
  try {
    if (body !== props.card.comments.find(c => c.id === id)?.body) await props.actions.edit(id, body)
    editingCommentId.value = null
  } catch {
    toast.add({ title: 'Falha ao editar o comentário', color: 'error' })
  } finally {
    savingCommentEdit.value = false
  }
}

async function handleRemove(id: number) {
  await props.actions.remove(id)
  emit('changed')
}

async function handlePublishComment(commentId: number, body: string) {
  const ok = await confirm({
    title: 'Publicar comentário no Azure DevOps?',
    description: body.length > 280 ? `${body.slice(0, 280)}…` : body,
    confirmLabel: 'Publicar'
  })
  if (!ok) return
  await props.actions.publish(commentId)
  emit('changed')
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

watch(() => props.card.id, () => {
  commentsTab.value = 'local'
  editingCommentId.value = null
})

watch(commentsTab, async (tab) => {
  if (tab !== 'ado') return
  loadingAdoDiscussion.value = true
  adoDiscussionError.value = null
  try {
    adoDiscussion.value = await $fetch<AdoDiscussionComment[]>(`/api/cards/${props.card.id}/ado-discussion`)
  } catch (error) {
    adoDiscussionError.value = (error as { data?: { statusMessage?: string } })?.data?.statusMessage ?? 'Falha ao carregar a Discussion do Azure DevOps'
  } finally {
    loadingAdoDiscussion.value = false
  }
})
</script>

<template>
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
        Comentários &middot; {{ card.comments.length }}
      </button>
      <button
        class="text-[11.5px] font-extrabold uppercase tracking-wide pb-2 -mb-px border-b-2"
        :class="commentsTab === 'ado' ? 'text-default border-primary' : 'text-muted border-transparent'"
        @click="commentsTab = 'ado'"
      >
        Discussão (ADO)
      </button>
    </div>
    <span
      v-else
      class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted"
    >
      Comentários &middot; {{ card.comments.length }}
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
      <div
        v-if="card.comments.length"
        class="flex flex-col gap-3"
      >
        <div
          v-for="comment in card.comments"
          :key="comment.id"
          class="anim-in group rounded-lg border bg-default overflow-hidden"
          :class="editingCommentId === comment.id ? 'border-primary/50' : 'border-default'"
        >
          <div class="flex items-center justify-between gap-2 px-3 py-1.5 bg-elevated/60 border-b border-default">
            <span class="flex items-center gap-2 min-w-0 text-[11.5px]">
              <span
                class="size-5 rounded-full grid place-items-center shrink-0"
                :class="comment.actor ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300' : 'bg-primary/15 text-primary'"
              >
                <UIcon
                  :name="comment.actor ? 'i-lucide-bot' : 'i-lucide-user'"
                  class="size-3"
                />
              </span>
              <span
                class="font-bold truncate"
                :title="comment.actor ? `Agente ${comment.actor} via MCP` : undefined"
              >{{ comment.actor ?? 'Você' }}</span>
              <span
                class="text-muted shrink-0"
                :title="new Date(comment.createdAt).toLocaleString()"
              >{{ formatRelativeTime(comment.createdAt) }}</span>
              <span
                v-if="new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000"
                class="text-muted italic shrink-0"
                :title="`Editado em ${new Date(comment.updatedAt).toLocaleString()}`"
              >editado</span>
              <span
                v-if="comment.adoCommentId"
                class="inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary/10 rounded-md px-1.5 py-0.5 shrink-0"
              >
                <UIcon
                  name="i-lucide-check"
                  class="size-2.5"
                />
                Publicado
              </span>
            </span>
            <div class="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
              <UButton
                v-if="card.ado && !comment.adoCommentId"
                label="Publicar no ADO"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="handlePublishComment(comment.id, comment.body)"
              />
              <UButton
                v-if="!comment.adoCommentId && editingCommentId !== comment.id"
                icon="i-lucide-pencil"
                size="xs"
                color="neutral"
                variant="ghost"
                title="Editar comentário"
                @click="startEditComment(comment)"
              />
              <UButton
                icon="i-lucide-trash-2"
                size="xs"
                color="neutral"
                variant="ghost"
                title="Excluir comentário"
                @click="handleRemove(comment.id)"
              />
            </div>
          </div>
          <div
            v-if="editingCommentId === comment.id"
            class="flex flex-col gap-2 p-2"
          >
            <MarkdownEditor
              v-model="editCommentDraft"
              height="160px"
              :on-upload-img="uploadImg"
            />
            <div class="flex items-center justify-end gap-2">
              <UButton
                label="Cancelar"
                size="xs"
                color="neutral"
                variant="ghost"
                @click="editingCommentId = null"
              />
              <UButton
                label="Salvar"
                icon="i-lucide-check"
                size="xs"
                :loading="savingCommentEdit"
                :disabled="!editCommentDraft.trim()"
                @click="submitEditComment"
              />
            </div>
          </div>
          <ClientOnly v-else>
            <MarkdownView
              class="comment-body"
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
        :on-upload-img="uploadImg"
      >
        <template #actions>
          <UButton
            label="Comentar"
            size="xs"
            :loading="postingComment"
            :disabled="!newComment.trim()"
            @click="submitComment"
          />
        </template>
      </MarkdownEditor>
      <UButton
        label="Comentar"
        size="sm"
        class="self-end"
        :loading="postingComment"
        :disabled="!newComment.trim()"
        @click="submitComment"
      />
    </template>
  </div>
</template>

<style scoped>
/* Comments are short notes, not documents: the document preview theme pads 24/32/48px, uses 16px
 * justified text and a 48rem column. Here the text is compact, left aligned and full width. */
.comment-body.mde-view :deep(.md-editor .md-editor-preview) {
  max-width: none;
  padding: 10px 14px 12px;
  font-size: 13.5px;
  line-height: 1.6;
}
.comment-body.mde-view :deep(.md-editor .md-editor-preview :is(p, li, blockquote)) {
  text-align: left;
  hyphens: manual;
}
.comment-body.mde-view :deep(.md-editor .md-editor-preview > :last-child) {
  margin-bottom: 0;
}
.comment-body.mde-view :deep(.md-editor .md-editor-preview p) {
  margin: 0 0 0.6em;
}
</style>
