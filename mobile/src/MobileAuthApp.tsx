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
  const [user, setUser] = useState<AuthUser | null>(null)
  // restoreSession só rejeita quando não deu para validar a sessão salva (rede, timeout,
  // 5xx): os tokens continuam no aparelho e a pessoa pode tentar de novo.
  const [restoreFailed, setRestoreFailed] = useState(false)
  const [restoreAttempt, setRestoreAttempt] = useState(0)

  useEffect(() => service.subscribeToSessionClear(() => setUser(null)), [service])

  useEffect(() => {
    let active = true
    service.restoreSession()
      .then((restoredUser) => {
        if (active) setUser(restoredUser)
      })
      .catch(() => {
        if (active) setRestoreFailed(true)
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

  if (restoreFailed) {
    return (
      <SafeAreaView style={styles.blocked}>
        <Text accessibilityRole="header" style={styles.blockedTitle}>Sem conexão</Text>
        <Text style={styles.blockedText}>
          Não foi possível validar sua sessão agora. Ela continua salva neste aparelho; verifique a conexão e tente novamente.
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setRestoreFailed(false)
            setInitializing(true)
            setRestoreAttempt((attempt) => attempt + 1)
          }}
          style={styles.logout}
        >
          <Text style={styles.logoutText}>Tentar novamente</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setRestoreFailed(false)
            void service.logout().catch(() => undefined)
          }}
          style={styles.secondary}
        >
          <Text style={styles.secondaryText}>Entrar com outra conta</Text>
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
  secondary: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: theme.colors.primary },
  secondaryText: { color: theme.colors.primary, fontWeight: '700' },
})
