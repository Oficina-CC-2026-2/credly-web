import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { mobileAuthService } from './auth/auth-service'
import type { AuthUser, LoginCredentials, MobileAuthService } from './auth/types'
import { LoginScreen } from './screens/LoginScreen'
import { theme } from './theme'
import { MobileWorkspace, type TravelServices } from './travel/MobileWorkspace'

type MobileAuthAppProps = {
  service?: MobileAuthService
  travelServices?: TravelServices
}

export function MobileAuthApp({ service = mobileAuthService, travelServices }: MobileAuthAppProps) {
  const [initializing, setInitializing] = useState(true)
  const [restoreError, setRestoreError] = useState(false)
  const [restoreAttempt, setRestoreAttempt] = useState(0)
  const [user, setUser] = useState<AuthUser | null>(null)

  useEffect(() => service.subscribeToSessionClear(() => setUser(null)), [service])

  useEffect(() => {
    let active = true
    service.restoreSession()
      .then((restoredUser) => {
        if (active) setUser(restoredUser)
      })
      .catch(() => {
        if (active) { setUser(null); setRestoreError(true) }
      })
      .finally(() => {
        if (active) setInitializing(false)
      })
    return () => {
      active = false
    }
  }, [service, restoreAttempt])

  if (initializing) {
    return (
      <View style={styles.loading} accessibilityLabel="Carregando sessão">
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  if (restoreError) {
    return (
      <SafeAreaView style={styles.blocked}>
        <Text accessibilityRole="header" style={styles.blockedTitle}>Não foi possível validar sua sessão</Text>
        <Text style={styles.blockedText}>Confira a conexão e tente novamente. Sua sessão segura foi preservada.</Text>
        <Pressable accessibilityRole="button" onPress={() => { setInitializing(true); setRestoreError(false); setRestoreAttempt((attempt) => attempt + 1) }} style={styles.logout}>
          <Text style={styles.logoutText}>Tentar restaurar sessão</Text>
        </Pressable>
      </SafeAreaView>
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

  const logout = async () => {
        setUser(null)
        try {
          await service.logout()
        } catch {
          // A sessão visual já foi encerrada mesmo se o armazenamento nativo falhar.
        }
  }

  if (user.role !== 'colaborador') {
    return (
      <SafeAreaView style={styles.blocked}>
        <Text accessibilityRole="header" style={styles.blockedTitle}>Acesso pelo painel web</Text>
        <Text style={styles.blockedText}>
          Este aplicativo é exclusivo para colaboradores. Seu perfil {user.role} deve usar o painel web do Credly.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => void logout()} style={styles.logout}>
          <Text style={styles.logoutText}>Sair com segurança</Text>
        </Pressable>
      </SafeAreaView>
    )
  }

  return <MobileWorkspace user={user} onLogout={logout} services={travelServices} />
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' },
  blocked: { flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#f7f8ff' },
  blockedTitle: { color: theme.colors.ink, fontSize: 26, fontWeight: '700' },
  blockedText: { color: theme.colors.secondary, fontSize: 16, lineHeight: 23 },
  logout: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: theme.colors.primary },
  logoutText: { color: '#fff', fontWeight: '700' },
})
