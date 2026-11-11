import type { ConfigContext, ExpoConfig } from 'expo/config'

// APP_VARIANT=homolog gera um app instalável ao lado do de produção, que
// continua definido só pelo app.json.
const isHomolog = process.env.APP_VARIANT === 'homolog'

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig
  if (!isHomolog) return base
  return {
    ...base,
    name: 'Credly (Homolog)',
    ios: { ...base.ios, bundleIdentifier: 'com.credly.mobile.homolog' },
    android: { ...base.android, package: 'com.credly.mobile.homolog' },
  }
}
