<script setup lang="ts">
const { boards, pending, refresh, deleteBoard } = useBoards()
await refresh()

// client-only: the week starts on the browser's Monday, and the numbers would only mismatch on hydration
const dashboard = ref(new Map<number, BoardDashboard>())
async function refreshDashboard() {
  const today = new Date()
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (today.getDay() + 6) % 7)
  try {
    const result = await $fetch<{ boards: BoardDashboard[] }>('/api/reports/dashboard', { query: { since: since.toISOString() } })
    dashboard.value = new Map(result.boards.map(b => [b.boardId, b]))
  } catch {
    // the board list still works without the numbers
  }
}
onMounted(refreshDashboard)

const totals = computed(() => {
  const rows = [...dashboard.value.values()]
  return {
    open: rows.reduce((sum, r) => sum + r.open, 0),
    overdue: rows.reduce((sum, r) => sum + r.overdue, 0),
    blocked: rows.reduce((sum, r) => sum + r.blocked, 0),
    weekMs: rows.reduce((sum, r) => sum + r.weekMs, 0),
    running: rows.find(r => r.runningTimer)
  }
})

const { confirm } = useConfirm()
const { notifyTrashed } = useTrash()

async function handleDelete(board: { id: number, name: string }) {
  const ok = await confirm({
    title: `Excluir "${board.name}"?`,
    description: 'O board vai para a lixeira com todas as colunas e cards, e pode ser restaurado por 30 dias.',
    confirmLabel: 'Excluir board'
  })
  if (!ok) return
  const trashItemId = await deleteBoard(board.id)
  notifyTrashed(trashItemId, `Board "${board.name}"`, () => {
    refresh()
    refreshDashboard()
  })
  refreshDashboard()
}
</script>

<template>
  <div class="px-4 sm:px-8 py-6 sm:py-10">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-1">
      <div>
        <h1 class="text-xl sm:text-2xl font-extrabold tracking-tight">
          Seus boards
        </h1>
        <p class="text-sm text-muted mt-1">
          {{ boards.length }} board{{ boards.length === 1 ? '' : 's' }} &middot; armazenado localmente
        </p>
      </div>
      <CreateBoardDialog @created="refresh(); refreshDashboard()" />
    </div>

    <div
      v-if="dashboard.size"
      class="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-6"
    >
      <div class="border border-default rounded-2xl px-4 py-3">
        <p class="text-xs text-muted">
          Abertos
        </p>
        <p class="text-xl font-extrabold tracking-tight">
          {{ totals.open }}
        </p>
      </div>
      <div class="border border-default rounded-2xl px-4 py-3">
        <p class="text-xs text-muted">
          Vencidos
        </p>
        <p
          class="text-xl font-extrabold tracking-tight"
          :class="totals.overdue ? 'text-error' : ''"
        >
          {{ totals.overdue }}
        </p>
      </div>
      <div class="border border-default rounded-2xl px-4 py-3">
        <p class="text-xs text-muted">
          Bloqueados
        </p>
        <p
          class="text-xl font-extrabold tracking-tight"
          :class="totals.blocked ? 'text-warning' : ''"
        >
          {{ totals.blocked }}
        </p>
      </div>
      <NuxtLink
        to="/reports"
        class="border border-default rounded-2xl px-4 py-3 hover:border-primary/50 transition-colors"
      >
        <p class="text-xs text-muted">
          Horas na semana
        </p>
        <p class="text-xl font-extrabold tracking-tight">
          {{ formatDuration(totals.weekMs) }}
        </p>
      </NuxtLink>
      <NuxtLink
        v-if="totals.running?.runningTimer"
        :to="`/boards/${totals.running.boardId}?card=${totals.running.runningTimer.cardId}`"
        class="col-span-2 lg:col-span-1 border border-primary/40 bg-primary/5 rounded-2xl px-4 py-3 min-w-0 hover:border-primary transition-colors"
      >
        <p class="text-xs text-muted flex items-center justify-between gap-2 whitespace-nowrap">
          Timer rodando
          <RunningTimer :started-at="totals.running.runningTimer.startedAt" />
        </p>
        <p class="text-sm font-semibold truncate mt-1">
          <span class="font-mono text-dimmed text-xs">#{{ totals.running.runningTimer.cardId }}</span>
          {{ totals.running.runningTimer.cardTitle }}
        </p>
      </NuxtLink>
      <div
        v-else
        class="col-span-2 lg:col-span-1 border border-dashed border-default rounded-2xl px-4 py-3 text-xs text-muted flex items-center"
      >
        Nenhum timer rodando
      </div>
    </div>

    <UEmpty
      v-if="!pending && boards.length === 0"
      icon="i-lucide-square-kanban"
      title="Nenhum board ainda"
      description="Crie o primeiro para começar. Tudo fica salvo localmente, sem nuvem."
      variant="outline"
      class="mt-8 py-12"
    />

    <div
      v-else
      class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-8"
    >
      <NuxtLink
        v-for="board in boards"
        :key="board.id"
        :to="`/boards/${board.id}`"
        class="group bg-default border border-default rounded-2xl p-5 flex flex-col gap-4 shadow-xs hover:border-primary/50 transition-colors"
      >
        <div class="flex items-start justify-between">
          <div class="w-9 h-9 rounded-[10px] bg-primary/10 flex items-center justify-center">
            <UIcon
              name="i-lucide-layout-dashboard"
              class="size-4.5 text-primary"
            />
          </div>
          <UButton
            icon="i-lucide-trash-2"
            size="xs"
            color="neutral"
            variant="ghost"
            class="opacity-0 group-hover:opacity-100"
            @click.stop.prevent="handleDelete(board)"
          />
        </div>
        <div>
          <p class="text-[16.5px] font-bold tracking-tight">
            {{ board.name }}
          </p>
          <p
            v-if="board.description"
            class="text-[12.5px] text-muted mt-1"
          >
            {{ board.description }}
          </p>
        </div>
        <div
          v-if="dashboard.get(board.id)"
          class="flex flex-wrap gap-1.5 text-[11.5px] font-semibold"
        >
          <span class="px-1.5 py-0.5 rounded-md bg-muted/60 text-muted">
            {{ dashboard.get(board.id)!.open }} aberto{{ dashboard.get(board.id)!.open === 1 ? '' : 's' }}
          </span>
          <span
            v-if="dashboard.get(board.id)!.overdue"
            class="px-1.5 py-0.5 rounded-md bg-error/15 text-error"
          >
            {{ dashboard.get(board.id)!.overdue }} vencido{{ dashboard.get(board.id)!.overdue === 1 ? '' : 's' }}
          </span>
          <span
            v-if="dashboard.get(board.id)!.blocked"
            class="px-1.5 py-0.5 rounded-md bg-warning/15 text-warning"
          >
            {{ dashboard.get(board.id)!.blocked }} bloqueado{{ dashboard.get(board.id)!.blocked === 1 ? '' : 's' }}
          </span>
          <span
            v-if="dashboard.get(board.id)!.weekMs"
            class="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary"
            title="Tempo registrado nesta semana"
          >
            {{ formatDuration(dashboard.get(board.id)!.weekMs) }} na semana
          </span>
        </div>
        <div class="flex items-center gap-3 text-xs text-muted border-t border-default pt-3.5 mt-auto">
          <span>{{ board.columnCount }} coluna{{ board.columnCount === 1 ? '' : 's' }}</span>
          <span>&middot;</span>
          <span>{{ board.cardCount }} card{{ board.cardCount === 1 ? '' : 's' }}</span>
          <RunningTimer
            v-if="dashboard.get(board.id)?.runningTimer"
            :started-at="dashboard.get(board.id)!.runningTimer!.startedAt"
            class="ms-auto"
            :title="`Timer rodando em #${dashboard.get(board.id)!.runningTimer!.cardId}`"
          />
        </div>
      </NuxtLink>
    </div>
  </div>
</template>
