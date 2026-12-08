<script setup lang="ts">
import DOMPurify from 'dompurify'
import type { UploadImgCallBack } from 'md-editor-v3'
import type { CardDetail } from '~/composables/useCard'

/** The card's description: the Markdown editor with its own draft, or the Azure DevOps HTML (read-only). */
const props = defineProps<{
  card: CardDetail
  uploadImg: (files: File[], callback: UploadImgCallBack) => void
  save: (description: string) => Promise<void>
}>()
const emit = defineEmits<{ saved: [] }>()

const sanitizedAdoDescription = computed(() => {
  const html = props.card.ado?.descriptionHtml
  return html ? DOMPurify.sanitize(html) : ''
})

const descriptionDraft = ref('')
const savingDescription = ref(false)
const descriptionDirty = ref(false)

watch(() => props.card.id, () => {
  descriptionDraft.value = props.card.description ?? ''
  descriptionDirty.value = false
}, { immediate: true })

// a remote change (other tab, MCP, sync) shows up here unless there are unsaved edits
watch(() => props.card.description, (description) => {
  if (!descriptionDirty.value) descriptionDraft.value = description ?? ''
})

function onDescriptionChange(value: string) {
  descriptionDraft.value = value
  descriptionDirty.value = value !== (props.card.description ?? '')
}

async function submitDescription() {
  if (!descriptionDirty.value) return
  savingDescription.value = true
  try {
    await props.save(descriptionDraft.value)
    descriptionDirty.value = false
    emit('saved')
  } finally {
    savingDescription.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between">
      <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">Descrição</span>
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
      :on-upload-img="uploadImg"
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
</template>
