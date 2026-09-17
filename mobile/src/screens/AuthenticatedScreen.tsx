import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import type { AuthUser } from '../auth/types'
import { theme } from '../theme'
import credlyWordmark from '../../assets/credly-wordmark.png'

type AuthenticatedScreenProps = {
  user: AuthUser
  onLogout(): Promise<void>
}

export function AuthenticatedScreen({ user, onLogout }: AuthenticatedScreenProps) {
  return (
    <View style={styles.page}>
      <View style={styles.card}>
        <Image
          source={credlyWordmark}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Credly"
        />
        <Text style={styles.eyebrow}>Sessão autenticada pela API</Text>
        <Text style={styles.title} accessibilityRole="header">Olá, {user.name}</Text>
        <Text style={styles.details}>{user.tenantName ?? 'Administração global'} · {user.role}</Text>
        <Text style={styles.note}>Os módulos internos serão conectados nas próximas entregas.</Text>
        <Pressable accessibilityRole="button" onPress={onLogout} style={styles.button}>
          <Text style={styles.buttonText}>Sair</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, backgroundColor: '#ffffff' },
  card: { width: '100%', maxWidth: 368, padding: 26, borderRadius: 16, backgroundColor: '#ffffff', elevation: 6, shadowColor: '#111827', shadowOpacity: 0.12, shadowRadius: 18 },
  logo: { width: 144, height: 52, alignSelf: 'center', marginBottom: 18 },
  eyebrow: { color: theme.colors.primary, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  title: { color: theme.colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  details: { color: theme.colors.secondary, fontSize: 13, textAlign: 'center', marginTop: 6 },
  note: { color: theme.colors.secondary, fontSize: 13, lineHeight: 19, textAlign: 'center', marginVertical: 22 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: theme.colors.primary },
  buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
})
