import { createEventStream } from 'h3'
import { subscribeChanges } from '../utils/events'

/** Server-sent events: one `change` message per successful write anywhere in the API. */
export default defineEventHandler(async (event) => {
  const stream = createEventStream(event)

  const unsubscribe = subscribeChanges((change) => {
    void stream.push({ event: 'change', data: JSON.stringify(change) })
  })
  const heartbeat = setInterval(() => {
    void stream.push({ event: 'ping', data: String(Date.now()) })
  }, 20_000)

  stream.onClosed(() => {
    clearInterval(heartbeat)
    unsubscribe()
  })

  return stream.send()
})
