import { getFlowReport } from '../../services/metrics'
import { parseMetricsQuery } from '../../utils/metricsQuery'

export default defineEventHandler((event) => {
  const { range, boardId } = parseMetricsQuery(event)
  return getFlowReport(range, boardId)
})
