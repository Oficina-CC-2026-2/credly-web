import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Fusos horários extremos em relação a Brasília (UTC-3): UTC (o do CI), UTC+14 (o dia local já é o
// seguinte boa parte do dia) e UTC-11 (o dia local ainda é o anterior). Os testes de datas e horas
// rodam em cada um deles além do fuso da máquina: código que lê o fuso do navegador em vez de
// America/Sao_Paulo falha em pelo menos um. TZ precisa vir da config (o runtime não troca o fuso
// de uma thread depois que ela começou).
const TIME_ZONES = ['UTC', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']
const TIME_ZONE_SENSITIVE_TESTS = [
  'src/lib/**/*.test.ts',
  'src/features/approvals/format.test.ts',
  'src/features/analytics/dashboard-view.test.ts',
  'src/features/fuso-horario.test.tsx',
]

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
    projects: [
      { extends: true, test: { name: 'default' } },
      ...TIME_ZONES.map((timeZone) => ({
        extends: true as const,
        test: {
          name: `fuso ${timeZone}`,
          include: TIME_ZONE_SENSITIVE_TESTS,
          env: { VITE_DEMO_MODE: 'false', TZ: timeZone },
        },
      })),
    ],
  },
  }
})
