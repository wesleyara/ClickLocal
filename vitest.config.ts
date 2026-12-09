import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // the same aliases Nuxt uses, so app code under test can import with them
    alias: {
      '#shared': fileURLToPath(new URL('./shared', import.meta.url)),
      '~': fileURLToPath(new URL('./app', import.meta.url))
    }
  },
  test: {
    environment: 'node',
    // mcp-server has its own dependencies and runner (`npm test` there)
    exclude: [...configDefaults.exclude, 'mcp-server/**']
  }
})
