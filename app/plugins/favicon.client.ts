/**
 * Dynamic favicon: the kanban icon gets a dot while a timer is running anywhere (this tab, another
 * tab or an agent through the MCP), so a forgotten timer shows up in the browser's tab strip.
 * Follows the server's change stream and rechecks the running timer when time entries change.
 */
const DOT = '<circle cx="26" cy="6" r="5.5" fill="#f43f5e" stroke="#fff" stroke-width="2"/>'

function iconSvg(running: boolean) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">`
    + `<style>.bg{fill:#7c3aed}.col{fill:#fff}@media (prefers-color-scheme:dark){.bg{fill:#a78bfa}.col{fill:#1c1917}}</style>`
    + `<rect class="bg" width="32" height="32" rx="8"/>`
    + `<rect class="col" x="6.5" y="7" width="5" height="18" rx="1.6"/>`
    + `<rect class="col" x="13.5" y="7" width="5" height="12" rx="1.6"/>`
    + `<rect class="col" x="20.5" y="7" width="5" height="7" rx="1.6"/>`
    + (running ? DOT : '')
    + `</svg>`
}

function setIcon(running: boolean) {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]')
  if (!link) return
  link.href = running ? `data:image/svg+xml,${encodeURIComponent(iconSvg(true))}` : '/favicon.svg'
}

export default defineNuxtPlugin(() => {
  let running: boolean | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  async function check() {
    try {
      const entry = await $fetch<{ id: number } | null>('/api/time-entries/running')
      const next = !!entry
      if (next !== running) {
        running = next
        setIcon(next)
      }
    } catch {
      // server restarting: keep the current icon, the next event retries
    }
  }

  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(check, 300)
  }

  check()
  const source = new EventSource('/api/events')
  // reconnecting after a drop may have missed a start or stop
  source.addEventListener('open', schedule)
  source.addEventListener('change', (message) => {
    try {
      const change = JSON.parse((message as MessageEvent<string>).data) as { path?: string }
      // timers live under /api/cards/:id/time-entries and /api/time-entries/:id; a deleted or
      // trashed card (or a backup import) can also take its running timer with it
      if (change.path && !/time-entries|^\/api\/(cards\/\d+$|trash|backup|boards\/\d+$)/.test(change.path)) return
    } catch {
      // malformed payload: recheck
    }
    schedule()
  })
})
