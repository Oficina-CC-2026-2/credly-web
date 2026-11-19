import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Alvo do proxy /api em desenvolvimento. Padrão: API local em 127.0.0.1:8000.
// Sobrescreva com VITE_API_PROXY_TARGET (variável de shell ou .env.local).
export default defineConfig(({ mode }) => {
  // loadEnv também inclui variáveis do shell (process.env) com o prefixo pedido.
  const env = loadEnv(mode, '.', '')
  const apiProxyTarget = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000'
  const demoModeEnabled = env.VITE_DEMO_MODE === 'true'
  const demoModeAllowedInProduction = env.VITE_ALLOW_DEMO_IN_PROD === 'true'
  if (mode === 'production' && demoModeEnabled && !demoModeAllowedInProduction) {
    throw new Error('VITE_DEMO_MODE=true não pode ser usado em produção sem VITE_ALLOW_DEMO_IN_PROD=true.')
  }

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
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
  }
})
