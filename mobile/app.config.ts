import type { ConfigContext, ExpoConfig } from 'expo/config'

// APP_VARIANT=homolog gera um app instalável ao lado do de produção, que
// continua definido só pelo app.json.
const isHomolog = process.env.APP_VARIANT === 'homolog'

/**
 * Build de release (`expo export`/`expo prebuild` com NODE_ENV=production, ou EAS Build) só sai
 * com a API em HTTPS. Em desenvolvimento (`expo start`) o http do emulador/LAN continua valendo.
 * Recebe o ambiente como argumento para poder ser testada sem mexer em `process.env`.
 */
export function requireSecureReleaseApi(env: Record<string, string | undefined>) {
  const release = env.NODE_ENV === 'production' || env.EAS_BUILD === 'true'
  if (!release) return
  const value = env.EXPO_PUBLIC_API_BASE_URL?.trim()
  if (!value) throw new Error('EXPO_PUBLIC_API_BASE_URL é obrigatória para gerar um build de release.')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL deve ser uma URL válida.')
  }
  if (url.protocol !== 'https:') throw new Error('Builds de release exigem EXPO_PUBLIC_API_BASE_URL com HTTPS.')
}

export default ({ config }: ConfigContext): ExpoConfig => {
  requireSecureReleaseApi(process.env)
  const base = config as ExpoConfig
  if (!isHomolog) return base
  return {
    ...base,
    name: 'Credly (Homolog)',
    ios: { ...base.ios, bundleIdentifier: 'com.credly.mobile.homolog' },
    android: { ...base.android, package: 'com.credly.mobile.homolog' },
  }
}
