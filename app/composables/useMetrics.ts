export interface DurationStats {
  count: number
  averageMs: number | null
  medianMs: number | null
  p85Ms: number | null
}

export interface FlowReport {
  leadTime: DurationStats
  cycleTime: DurationStats
  completed: { id: number, title: string, boardId: number, completedAt: string, leadMs: number, cycleMs: number | null }[]
  throughput: { week: string, count: number }[]
  cfd: { days: string[], bands: { key: string, label: string, color: string, counts: number[] }[] }
}

export interface ActorRow {
  actor: string | null
  created: number
  moved: number
  completed: number
  comments: number
  trackedMs: number
}

export interface BoardDashboard {
  boardId: number
  open: number
  overdue: number
  blocked: number
  weekMs: number
  runningTimer: null | { entryId: number, cardId: number, cardTitle: string, startedAt: string }
}

/** "3d 4h", "5h 20min", "12min": coarse, for lead and cycle times that span days. */
export function formatSpan(ms: number | null) {
  if (ms === null) return '—'
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return `${minutes}min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}min` : `${hours}h`
  const days = Math.floor(hours / 24)
  return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`
}

/** Fetches a metrics endpoint for the report filters, ignoring answers to stale requests. */
export function useMetricsReport<T>(path: string, params: () => { from: string, to: string, boardId: number | null }) {
  const data = ref<T | null>(null) as Ref<T | null>
  const pending = ref(false)
  const error = ref<string | null>(null)

  let requestId = 0
  async function refresh() {
    const { from, to, boardId } = params()
    if (!from || !to || from > to) return
    const current = ++requestId
    pending.value = true
    error.value = null
    try {
      const result = await $fetch<T>(path, { query: { from, to, boardId: boardId ?? undefined } }) as T
      if (current === requestId) data.value = result
    } catch {
      if (current === requestId) error.value = 'Não foi possível carregar as métricas'
    } finally {
      if (current === requestId) pending.value = false
    }
  }

  watch(params, refresh, { deep: true, immediate: true })
  return { data, pending, error, refresh }
}
