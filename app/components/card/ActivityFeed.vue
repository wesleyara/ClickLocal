<script setup lang="ts">
import type { ActivityEntry } from '~/composables/useActivity'
import { CARD_PRIORITY_LABELS, type CardPriority } from '#shared/utils/workflow'

const props = defineProps<{ entries: ActivityEntry[] }>()

const VISIBLE_LIMIT = 5
const showAll = ref(false)
const visibleEntries = computed(() => showAll.value ? props.entries : props.entries.slice(0, VISIBLE_LIMIT))

function describe(entry: ActivityEntry): { icon: string, text: string } {
  const payload = entry.payload ?? {}

  switch (entry.eventType) {
    case 'card_created':
      return { icon: 'i-lucide-plus', text: 'Card criado' }
    case 'title_changed':
      return { icon: 'i-lucide-pencil', text: `Renomeado para "${payload.to}"` }
    case 'description_changed':
      return { icon: 'i-lucide-pencil', text: 'Atualizou a descrição' }
    case 'moved_column':
      return { icon: 'i-lucide-arrow-right-left', text: 'Mudou de coluna' }
    case 'due_date_changed':
      return { icon: 'i-lucide-calendar', text: payload.to ? 'Alterou o prazo' : 'Removeu o prazo' }
    case 'priority_changed':
      return { icon: 'i-lucide-flag', text: payload.to ? `Prioridade definida como ${CARD_PRIORITY_LABELS[payload.to as CardPriority]?.toLowerCase() ?? String(payload.to)}` : 'Removeu a prioridade' }
    case 'dependency_added':
      return { icon: 'i-lucide-octagon-x', text: `Bloqueado por #${payload.blockerId} "${payload.title}"` }
    case 'dependency_removed':
      return { icon: 'i-lucide-octagon-minus', text: `Deixou de ser bloqueado por #${payload.blockerId}` }
    case 'card_archived':
      return { icon: 'i-lucide-archive', text: 'Arquivou o card' }
    case 'card_unarchived':
      return { icon: 'i-lucide-archive-restore', text: 'Restaurou o card' }
    case 'subtask_added':
      return { icon: 'i-lucide-check-square', text: `Adicionou o item "${payload.title}"` }
    case 'subtask_completed':
      return { icon: 'i-lucide-check-square', text: `Concluiu o item "${payload.title}"` }
    case 'subtask_reopened':
      return { icon: 'i-lucide-square', text: `Reabriu o item "${payload.title}"` }
    case 'subtask_removed':
      return { icon: 'i-lucide-x', text: `Removeu o item "${payload.title}"` }
    case 'child_card_added':
      return { icon: 'i-lucide-git-branch', text: `Adicionou o card filho "${payload.title}"` }
    case 'tag_added':
      return { icon: 'i-lucide-tag', text: `Adicionou a tag "${payload.tagName}"` }
    case 'tag_removed':
      return { icon: 'i-lucide-tag', text: `Removeu a tag "${payload.tagName}"` }
    case 'comment_added':
      return { icon: 'i-lucide-message-square', text: 'Comentou' }
    case 'time_entry_added':
      return {
        icon: 'i-lucide-clock',
        text: `Registrou ${formatElapsed(payload.durationMs as number)}${payload.source === 'manual' ? ' manualmente' : ''}`
      }
    default:
      return { icon: 'i-lucide-circle', text: entry.eventType }
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <span class="text-[11.5px] font-extrabold uppercase tracking-wide text-muted">Atividade</span>

    <div
      v-if="!entries.length"
      class="text-[12.5px] text-muted"
    >
      No activity yet.
    </div>

    <div
      v-else
      class="flex flex-col gap-3.5"
    >
      <div
        v-for="entry in visibleEntries"
        :key="entry.id"
        class="anim-in flex gap-2.5"
      >
        <div class="size-[22px] rounded-md bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
          <UIcon
            :name="describe(entry).icon"
            class="size-3 text-primary"
          />
        </div>
        <div class="text-[12.5px] leading-snug">
          {{ describe(entry).text }}
          <div class="text-[11px] text-muted flex items-center gap-1.5 flex-wrap">
            <AgentBadge :actor="entry.actor" />
            {{ new Date(entry.createdAt).toLocaleString() }}
          </div>
        </div>
      </div>

      <button
        v-if="entries.length > VISIBLE_LIMIT"
        class="flex items-center gap-1 text-[12px] font-bold text-primary self-start"
        @click="showAll = !showAll"
      >
        <UIcon
          :name="showAll ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          class="size-3.5"
        />
        {{ showAll ? 'Show less' : `Show more (${entries.length - VISIBLE_LIMIT})` }}
      </button>
    </div>
  </div>
</template>
