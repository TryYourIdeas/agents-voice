import tailwindcss from '@tailwindcss/vite'

export default defineNuxtConfig({
  compatibilityDate: '2026-10-01',
  devtools: { enabled: false },
  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },
  runtimeConfig: {
    // Root of the generate-posts scripts project (parent of ui/ by default).
    generatePostsRoot: '',
    addDebugLogs: '',
    // Bearer token required by the /api/v1/* routes (set NUXT_API_TOKEN). Empty = those routes answer 503.
    apiToken: '',
  },
})
