import { defineConfig } from 'vite'

export default defineConfig({
  base: '/piano-flow/',
  build: {
    // The Firestore SDK (~580 kB) is the only chunk above the default limit. It is loaded
    // on demand after sign-in, so it never blocks the first paint.
    chunkSizeWarningLimit: 650,
  },
})
