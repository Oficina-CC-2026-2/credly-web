/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_SPRINT3_MODE?: 'api' | 'demo'
  readonly VITE_DEMO_SCENARIO?: 'success' | 'error'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
