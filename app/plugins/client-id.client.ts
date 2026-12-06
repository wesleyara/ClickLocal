export default defineNuxtPlugin(() => {
  const clientId = useClientId()
  globalThis.$fetch = $fetch.create({
    onRequest({ options }) {
      const headers = new Headers(options.headers as HeadersInit | undefined)
      headers.set('x-client-id', clientId)
      options.headers = headers
    }
  })
})
