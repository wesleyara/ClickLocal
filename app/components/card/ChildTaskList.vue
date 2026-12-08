<script setup lang="ts">
import type { CardChildSummary } from '~/composables/useCard'

defineProps<{ children: CardChildSummary[] }>()
const emit = defineEmits<{
  add: [title: string]
  open: [id: number]
  move: [id: number, columnId: number]
}>()

const adding = ref(false)
const newTitle = ref('')

function submit() {
  const title = newTitle.value.trim()
  if (title) emit('add', title)
  newTitle.value = ''
  adding.value = false
}
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">
      Cards filhos &middot; {{ children.length }}
    </span>

    <div
      v-if="children.length"
      class="flex flex-col gap-1.5"
    >
      <div
        v-for="child in children"
        :key="child.id"
        class="flex items-center gap-2.5 px-2.5 border border-default rounded-lg hover:bg-elevated"
      >
        <button
          type="button"
          class="flex-1 min-w-0 flex items-center gap-2.5 py-2 text-left"
          @click="emit('open', child.id)"
        >
          <UIcon
            name="i-lucide-git-branch"
            class="size-3.5 text-muted shrink-0"
          />
          <span
            class="text-[13px] flex-1 truncate"
            :class="child.archived ? 'line-through text-muted' : ''"
          >{{ child.title }}</span>
          <span
            v-if="child.subtaskCount > 0"
            class="text-[11px] text-muted shrink-0"
          >{{ child.subtaskDoneCount }}/{{ child.subtaskCount }}</span>
          <RunningTimer
            v-if="child.runningTimerStartedAt || child.childRunningTimerStartedAt"
            :started-at="(child.runningTimerStartedAt || child.childRunningTimerStartedAt)!"
            :from-child="!child.runningTimerStartedAt"
            class="text-[11px] shrink-0"
          />
        </button>
        <StatusPicker
          :column-id="child.columnId"
          :name="child.columnName"
          :color="child.columnColor"
          @select="emit('move', child.id, $event)"
        />
        <UIcon
          name="i-lucide-chevron-right"
          class="size-3.5 text-muted shrink-0 cursor-pointer"
          @click="emit('open', child.id)"
        />
      </div>
    </div>

    <UInput
      v-if="adding"
      v-model="newTitle"
      autofocus
      placeholder="Título da subtask"
      size="sm"
      @keydown.enter="submit"
      @keydown.esc="adding = false"
      @blur="submit"
    />
    <button
      v-else
      class="flex items-center gap-1.5 text-muted hover:text-default text-[12.5px] font-semibold self-start"
      @click="adding = true"
    >
      <UIcon
        name="i-lucide-plus"
        class="size-3.5"
      />
      Adicionar card filho
    </button>
  </div>
</template>
