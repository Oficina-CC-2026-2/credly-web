import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { mobileAuthService } from './auth/auth-service'
import type { AuthUser, LoginCredentials, MobileAuthService } from './auth/types'
import { AuthenticatedScreen } from './screens/AuthenticatedScreen'
import { LoginScreen } from './screens/LoginScreen'
import { theme } from './theme'

type MobileAuthAppProps = {
  service?: MobileAuthService
}

export function MobileAuthApp({ service = mobileAuthService }: MobileAuthAppProps) {
  const [initializing, setInitializing] = useState(true)
  const [user, setUser] = useState<AuthUser | null>(null)

  useEffect(() => service.subscribeToSessionClear(() => setUser(null)), [service])

  useEffect(() => {
    let active = true
    service.restoreSession()
      .then((restoredUser) => {
        if (active) setUser(restoredUser)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setInitializing(false)
      })
    return () => {
      active = false
    }
  }, [service])

  if (initializing) {
    return (
      <View style={styles.loading} accessibilityLabel="Carregando sessão">
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  if (!user) {
    return (
      <LoginScreen
        onLogin={async (credentials: LoginCredentials) => {
          setUser(await service.login(credentials))
        }}
      />
    )
  }

  return (
    <AuthenticatedScreen
      user={user}
      onLogout={async () => {
        setUser(null)
        try {
          await service.logout()
        } catch {
          // A sessão visual já foi encerrada mesmo se o armazenamento nativo falhar.
        }
      }}
    />
  )
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
})
