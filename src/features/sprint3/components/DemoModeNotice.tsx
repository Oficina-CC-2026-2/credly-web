import { isSprint3Demo } from '../service-mode'

export function DemoModeNotice() {
  if (!isSprint3Demo) return null
  return (
    <p className="demo-mode-notice" role="status">
      Modo de demonstração — aguardando integração com a API.
    </p>
  )
}
