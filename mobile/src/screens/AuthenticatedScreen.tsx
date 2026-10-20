import { useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { accessProfileFor } from '../auth/access-control'
import type { AuthUser } from '../auth/types'
import { theme } from '../theme'
import credlyWordmark from '../../assets/credly-wordmark.png'
import { ExpenseRegistrationScreen } from './ExpenseRegistrationScreen'

type AuthenticatedScreenProps = {
  user: AuthUser
  onLogout(): Promise<void>
}

function BulletList({ items, blocked = false }: { items: string[]; blocked?: boolean }) {
  return (
    <View style={styles.list}>
      {items.map((item) => (
        <View key={item} style={styles.listItem}>
          <Text style={[styles.bullet, blocked && styles.blockedBullet]}>{blocked ? '×' : '✓'}</Text>
          <Text style={styles.listText}>{item}</Text>
        </View>
      ))}
    </View>
  )
}

export function AuthenticatedScreen({ user, onLogout }: AuthenticatedScreenProps) {
  const profile = accessProfileFor(user)
  const [loggingOut, setLoggingOut] = useState(false)

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} automaticallyAdjustContentInsets>
        <View style={styles.header}>
          <Image source={credlyWordmark} style={styles.logo} resizeMode="contain" accessibilityLabel="Credly" />
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Sessão validada pela API</Text>
            <Text style={styles.title} accessibilityRole="header">Olá, {user.name}</Text>
            <Text style={styles.statement}>{profile.statement(user)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.badge}><Text style={styles.badgeText}>{profile.label}</Text></View>
          <Text style={styles.sectionTitle} accessibilityRole="header">Sua sessão</Text>
          <View style={styles.fact}><Text style={styles.factLabel}>E-mail</Text><Text style={styles.factValue}>{user.email}</Text></View>
          <View style={styles.fact}><Text style={styles.factLabel}>Tenant</Text><Text style={styles.factValue}>{user.tenantName ?? 'Plataforma global'}</Text></View>
          <View style={styles.fact}><Text style={styles.factLabel}>Papel da API</Text><Text style={styles.factValue}>{user.role}</Text></View>
          <View style={styles.scopeBox}>
            <Text style={styles.scopeLabel}>Escopo de dados</Text>
            <Text style={styles.scopeText}>{profile.scope(user)}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle} accessibilityRole="header">Permissões</Text>
          <Text style={styles.helper}>
            {profile.usesRoleFallback
              ? 'Demonstração de UX derivada do papel. A autorização definitiva depende da API.'
              : 'Permissões retornadas pela API.'}
          </Text>
          <View style={styles.permissions}>
            {profile.permissions.map((permission) => (
              <View key={permission} style={styles.permissionChip}>
                <Text style={styles.permissionText}>{permission}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.columns}>
          <View style={styles.columnCard}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Áreas disponíveis</Text>
            <BulletList items={profile.allowedAreas} />
          </View>
          <View style={styles.columnCard}>
            <Text style={styles.sectionTitle} accessibilityRole="header">Fora do seu perfil</Text>
            <BulletList items={profile.blockedAreas} blocked />
          </View>
        </View>

        {user.role === 'colaborador' ? <ExpenseRegistrationScreen /> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: loggingOut, disabled: loggingOut }}
          disabled={loggingOut}
          onPress={async () => {
            setLoggingOut(true)
            try { await onLogout() } finally { setLoggingOut(false) }
          }}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed, loggingOut && styles.buttonDisabled]}
        >
          {loggingOut ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.buttonText}>Sair com segurança</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f7f8ff' },
  page: { flexGrow: 1, paddingHorizontal: 18, paddingVertical: 26, gap: 14, backgroundColor: '#f7f8ff' },
  header: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14 },
  logo: { width: 164, height: 55 },
  headerCopy: { gap: 5 },
  eyebrow: { color: theme.colors.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  title: { color: theme.colors.ink, fontSize: 28, fontWeight: '700' },
  statement: { color: theme.colors.secondary, fontSize: 14, lineHeight: 21 },
  card: { width: '100%', maxWidth: 720, alignSelf: 'center', padding: 20, gap: 12, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: '#dfe3f8', backgroundColor: '#ffffff', elevation: 4, shadowColor: '#111827', shadowOpacity: 0.09, shadowRadius: 14 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: '#eef0ff' },
  badgeText: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  sectionTitle: { color: theme.colors.ink, fontSize: 17, fontWeight: '700' },
  fact: { gap: 2 },
  factLabel: { color: theme.colors.secondary, fontSize: 11, fontWeight: '600', textTransform: 'uppercase' },
  factValue: { color: theme.colors.ink, fontSize: 14 },
  scopeBox: { padding: 13, borderRadius: 10, backgroundColor: '#f4f5ff' },
  scopeLabel: { color: theme.colors.primary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  scopeText: { marginTop: 4, color: theme.colors.ink, fontSize: 13, lineHeight: 19 },
  helper: { color: theme.colors.secondary, fontSize: 12, lineHeight: 18 },
  permissions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  permissionChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#cbd1ff', backgroundColor: '#f7f8ff' },
  permissionText: { color: '#2537ad', fontSize: 11, fontWeight: '600' },
  columns: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14 },
  columnCard: { padding: 20, gap: 11, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: '#dfe3f8', backgroundColor: '#ffffff' },
  list: { gap: 8 },
  listItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bullet: { width: 18, color: '#16734a', fontSize: 15, fontWeight: '800' },
  blockedBullet: { color: '#b42318' },
  listText: { flex: 1, color: theme.colors.secondary, fontSize: 13, lineHeight: 19 },
  button: { width: '100%', maxWidth: 720, minHeight: 50, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: theme.colors.primary },
  buttonPressed: { backgroundColor: theme.colors.primaryPressed },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
})
