import { getActorReport } from '../../services/metrics'
import { parseMetricsQuery } from '../../utils/metricsQuery'

export default defineEventHandler((event) => {
  const { range, boardId } = parseMetricsQuery(event)
  return getActorReport(range, boardId)
})
