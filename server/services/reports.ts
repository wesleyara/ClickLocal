import { reportRepository, type TimeEntryFilter } from '../repositories/reportRepository'
import { rootCard } from '../utils/cardTree'
import { aggregateTimeEntries, type ReportGroupBy } from '../utils/timeReport'

export async function getTimeReport(filter: TimeEntryFilter, groupBy: ReportGroupBy) {
  const rows = await reportRepository.findTimeEntries(filter)
  const entries = rows.map(({ card: { column, tags, ...card }, ...entry }) => ({
    ...entry,
    card: { ...card, board: column.board, tags: tags.map(t => t.tag) }
  }))

  // per card, a subtask's time is credited to its main task
  if (groupBy === 'card') {
    const byId = new Map((await reportRepository.findCards()).map(c => [c.id, c]))
    for (const entry of entries) {
      const root = rootCard(byId, entry.card.id)
      if (root) entry.card = { ...entry.card, id: root.id, title: root.title, board: root.column.board }
    }
  }

  return {
    from: filter.from?.toISOString() ?? null,
    to: filter.to?.toISOString() ?? null,
    ...aggregateTimeEntries(entries, groupBy)
  }
}
