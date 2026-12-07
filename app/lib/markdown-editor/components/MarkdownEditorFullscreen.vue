<script setup lang="ts">
import { DialogContent, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { onBeforeUnmount, watch } from 'vue'

import type { MarkdownEditorFullscreenProps } from '../models/markdown-editor-fullscreen.models'

const props = defineProps<MarkdownEditorFullscreenProps>()

const open = defineModel<boolean>('open', { required: true })
let previouslyFocused: HTMLElement | null = null
let previousOverflow = ''

function teardown() {
  document.body.style.overflow = previousOverflow
  previouslyFocused?.focus()
  previouslyFocused = null
}

watch(open, (value) => {
  if (value) {
    previouslyFocused = document.activeElement as HTMLElement | null
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    teardown()
  }
})

onBeforeUnmount(() => {
  if (open.value) teardown()
})
</script>

<template>
  <!-- Diálogo do reka (e não um Teleport solto): quando o editor está dentro de um modal, ele
       precisa entrar na pilha de camadas, senão o modal trata o clique como "fora" e fecha. -->
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogContent
        class="mde-root mde-fullscreen"
        :class="{ 'mde-dark': props.theme === 'dark' }"
        :aria-describedby="undefined"
      >
        <DialogTitle class="mde-sr-only">
          Editor
        </DialogTitle>
        <slot />
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
