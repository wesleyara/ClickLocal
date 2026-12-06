<script setup lang="ts">
import {
  MarkdownEditor as Editor,
  calloutsPlugin,
  copyMarkdownPlugin,
  dateTimePlugin,
  emojiPlugin,
  exportPdfPlugin,
  extraBlocksPlugin,
  heroPlugin,
  tableEditorPlugin,
  templatesPlugin,
  textTransformPlugin
} from '~/lib/markdown-editor'
import type { UploadImgEvent } from 'md-editor-v3'

const props = withDefaults(defineProps<{
  modelValue: string
  height?: string
  onUploadImg?: UploadImgEvent
}>(), {
  height: '240px',
  onUploadImg: undefined
})

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const colorMode = useColorMode()
const theme = computed(() => colorMode.value === 'dark' ? 'dark' : 'light')
const { preferences, editorSettings } = useEditorPreferences()
const toast = useToast()

// Same toolbar plugins as LocalMd, tucked into the "More tools" menu.
const plugins = [
  heroPlugin(),
  calloutsPlugin(),
  tableEditorPlugin(),
  extraBlocksPlugin(),
  textTransformPlugin(),
  emojiPlugin(),
  dateTimePlugin(),
  templatesPlugin(),
  copyMarkdownPlugin({ onCopied: () => toast.add({ title: 'Markdown copiado', color: 'success' }) }),
  exportPdfPlugin()
]
</script>

<template>
  <ClientOnly>
    <Editor
      :model-value="props.modelValue"
      :height="props.height"
      :on-upload-img="props.onUploadImg"
      :theme="theme"
      :preview-theme="preferences.previewTheme"
      :editor-settings="editorSettings"
      :plugins="plugins"
      language="pt-BR"
      @update:model-value="emit('update:modelValue', $event)"
    >
      <template #actions>
        <slot name="actions" />
      </template>
    </Editor>
    <template #fallback>
      <div
        class="rounded-md border border-default bg-elevated/50"
        :style="{ height: props.height }"
      />
    </template>
  </ClientOnly>
</template>
