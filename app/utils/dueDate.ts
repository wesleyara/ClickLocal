export type DueStatus = 'overdue' | 'today' | 'tomorrow'

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/** Where a due date sits relative to today; null when it is further out, missing, or the card is done. */
export function dueStatus(dueDate: string | null | undefined, done = false, now = new Date()): DueStatus | null {
  if (!dueDate || done) return null
  const day = startOfDay(new Date(dueDate)).getTime()
  const today = startOfDay(now).getTime()
  if (day < today) return 'overdue'
  if (day === today) return 'today'
  if (day === today + 86400000) return 'tomorrow'
  return null
}

export const DUE_STATUS_LABELS: Record<DueStatus, string> = {
  overdue: 'Vencido',
  today: 'Vence hoje',
  tomorrow: 'Vence amanhã'
}

/** Tailwind classes for the due chip on a card. */
export const DUE_STATUS_CLASSES: Record<DueStatus, string> = {
  overdue: 'bg-error/15 text-error font-bold',
  today: 'bg-warning/15 text-warning font-bold',
  tomorrow: 'bg-info/15 text-info font-semibold'
}

/** ISO date → `YYYY-MM-DD` in local time, for `<input type="date">`. */
export function toDateInput(iso: string | null | undefined) {
  if (!iso) return ''
  const date = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** `YYYY-MM-DD` → ISO at local noon, so the day never shifts across time zones. */
export function fromDateInput(value: string) {
  if (!value) return null
  const [y, m, d] = value.split('-').map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d, 12).toISOString()
}

export function formatDueDate(iso: string) {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}
