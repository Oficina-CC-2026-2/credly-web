import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { theme } from '../theme'

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Não foi possível concluir a operação. Tente novamente.'
}

export function validIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function Button({ label, onPress, disabled = false, secondary = false }: {
  label: string
  onPress(): void
  disabled?: boolean
  secondary?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, secondary && styles.secondaryButton, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  )
}

export function Page({ title, subtitle, children, onBack }: {
  title: string
  subtitle?: string
  children: ReactNode
  onBack?: () => void
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        {onBack ? <Button label="Voltar" onPress={onBack} secondary /> : null}
        <Text style={styles.eyebrow}>Credly • Colaborador</Text>
        <Text accessibilityRole="header" style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: '#f7f8ff' },
  page: { flexGrow: 1, padding: 20, gap: 14, backgroundColor: '#f7f8ff' },
  eyebrow: { color: theme.colors.primary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: theme.colors.ink, fontSize: 28, fontWeight: '700' },
  subtitle: { color: theme.colors.secondary, fontSize: 14, lineHeight: 21 },
  card: { padding: 18, gap: 12, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dfe3f8' },
  cardTitle: { color: theme.colors.ink, fontSize: 18, fontWeight: '700' },
  body: { color: '#4b5563', fontSize: 14, lineHeight: 21 },
  label: { color: theme.colors.ink, fontSize: 13, fontWeight: '600' },
  notice: { padding: 14, gap: 10, borderRadius: 12, backgroundColor: '#eef0ff' },
  warning: { color: '#925a00', fontSize: 13, lineHeight: 19 },
  error: { color: theme.colors.error, fontSize: 13, lineHeight: 20 },
  success: { color: '#16734a', fontSize: 13, lineHeight: 20, fontWeight: '700' },
  button: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: theme.colors.primary },
  secondaryButton: { backgroundColor: '#fff', borderWidth: 1, borderColor: theme.colors.primary },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  secondaryButtonText: { color: theme.colors.primary },
  preview: { height: 260, width: '100%', backgroundColor: '#f7f8ff' },
  category: { padding: 12, borderWidth: 1, borderColor: '#dfe3f8', borderRadius: 10 },
  categorySelected: { borderColor: theme.colors.primary, backgroundColor: '#eef0ff' },
  input: { minHeight: 48, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, color: theme.colors.ink },
  resultTitle: { fontSize: 22, fontWeight: '700' },
  conforme: { color: '#16734a' },
  alerta: { color: '#925a00' },
  violacao: { color: theme.colors.error },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  badgeNeutral: { backgroundColor: '#f3f4f6', borderColor: '#d1d5db' },
  badgeNeutralText: { color: '#374151' },
  badgeInfo: { backgroundColor: '#eef0ff', borderColor: '#c7ccf5' },
  badgeInfoText: { color: theme.colors.primary },
  badgeSuccess: { backgroundColor: '#e8f6ee', borderColor: '#a7dcbf' },
  badgeSuccessText: { color: '#16734a' },
  badgeWarning: { backgroundColor: '#fff6e5', borderColor: '#f3cf8a' },
  badgeWarningText: { color: '#925a00' },
  badgeError: { backgroundColor: '#fdecec', borderColor: '#f3b4b4' },
  badgeErrorText: { color: theme.colors.error },
  suggestion: { padding: 12, gap: 4, borderRadius: 10, backgroundColor: '#f7f8ff', borderWidth: 1, borderColor: '#dfe3f8' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
})
