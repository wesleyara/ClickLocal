// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@pinia/nuxt'
  ],

  components: [
    { path: '~/components', pathPrefix: false }
  ],

  devtools: {
    enabled: true
  },

  app: {
    head: {
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/site.webmanifest' }
      ],
      meta: [
        { name: 'theme-color', content: '#7c3aed' }
      ]
    }
  },

  css: ['~/assets/css/main.css'],

  // Fonts come from @fontsource (npm, self-hosted): no font provider fetching from the network.
  ui: {
    fonts: false
  },

  devServer: {
    port: 8880
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    // useEvent() anywhere in the server: lets the activity log know who (user or agent) made a change.
    experimental: { asyncContext: true }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  }
})
