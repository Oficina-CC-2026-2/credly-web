import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    environment: 'jsdom',
    // Os testes não dependem do .env local: o modo demonstração começa desligado.
    env: { VITE_DEMO_MODE: 'false' },
    globals: true,
    setupFiles: './src/test/setup.ts',
    exclude: ['mobile/**', '**/node_modules/**', '**/dist/**'],
    pool: 'threads',
    maxWorkers: 1,
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
    },
  },
})
