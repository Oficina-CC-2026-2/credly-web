export type Sprint3Mode = 'api' | 'demo'
export type DemoScenario = 'success' | 'error'

function readMode(value: string | undefined): Sprint3Mode {
  if (value === undefined || value === 'api') return 'api'
  if (value === 'demo') return 'demo'
  throw new Error(`VITE_SPRINT3_MODE inválido: ${value}`)
}

function readScenario(value: string | undefined): DemoScenario {
  if (value === undefined || value === 'success') return 'success'
  if (value === 'error') return 'error'
  throw new Error(`VITE_DEMO_SCENARIO inválido: ${value}`)
}

export const sprint3Mode = readMode(import.meta.env.VITE_SPRINT3_MODE)
export const demoScenario = readScenario(import.meta.env.VITE_DEMO_SCENARIO)
export const isSprint3Demo = sprint3Mode === 'demo'

export function demoDelay(milliseconds = 220): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, milliseconds))
}

export function assertDemoSuccess(): void {
  if (demoScenario === 'error') {
    throw new Error('Falha simulada do modo de demonstração.')
  }
}
