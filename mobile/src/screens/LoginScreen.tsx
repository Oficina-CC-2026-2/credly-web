import { useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import type { LoginCredentials } from '../auth/types'
import { ApiError, ApiUnavailableError, InvalidCredentialsError } from '../auth/errors'
import { theme } from '../theme'
import credlyWordmark from '../../assets/credly-wordmark.png'

type LoginScreenProps = {
  onLogin(credentials: LoginCredentials): Promise<void>
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const passwordRef = useRef<TextInput>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit() {
    if (submitting) return
    const nextErrors = {
      email: !email.trim()
        ? 'Informe o e-mail corporativo.'
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? 'Informe um e-mail válido.'
          : undefined,
      password: password ? undefined : 'Informe a senha.',
    }
    setErrors(nextErrors)
    setFeedback('')
    if (nextErrors.email || nextErrors.password) return

    setSubmitting(true)
    try {
      await onLogin({ email, password, rememberMe })
    } catch (error) {
      if (
        error instanceof InvalidCredentialsError ||
        error instanceof ApiUnavailableError ||
        error instanceof ApiError
      ) {
        setFeedback(error.message)
      } else {
        setFeedback('Não foi possível entrar agora. Tente novamente.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Image
          source={credlyWordmark}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="Credly"
        />

        <View style={styles.card} accessibilityRole="summary">
          <Text style={styles.title} accessibilityRole="header">Entrar</Text>
          <Text style={styles.profile}>Colaborador</Text>

          <Text style={styles.label}>E-mail corporativo</Text>
          <TextInput
            accessibilityLabel="E-mail corporativo"
            accessibilityState={{ disabled: submitting }}
            autoCapitalize="none"
            autoComplete="email"
            editable={!submitting}
            inputMode="email"
            keyboardType="email-address"
            onChangeText={(value) => {
              setEmail(value)
              setErrors((current) => ({ ...current, email: undefined }))
              setFeedback('')
            }}
            onSubmitEditing={() => passwordRef.current?.focus()}
            placeholder="seu.nome@empresa.com.br"
            returnKeyType="next"
            style={[styles.input, errors.email && styles.inputInvalid]}
            value={email}
          />
          <Text style={[styles.fieldMessage, errors.email && styles.error]} accessibilityLiveRegion="polite">
            {errors.email ?? ' '}
          </Text>

          <Text style={styles.label}>Senha</Text>
          <View style={[styles.passwordRow, errors.password && styles.inputInvalid]}>
            <TextInput
              ref={passwordRef}
              accessibilityLabel="Senha"
              autoComplete="current-password"
              editable={!submitting}
              onChangeText={(value) => {
                setPassword(value)
                setErrors((current) => ({ ...current, password: undefined }))
                setFeedback('')
              }}
              onSubmitEditing={submit}
              placeholder="Digite sua senha"
              returnKeyType="done"
              secureTextEntry={!passwordVisible}
              style={styles.passwordInput}
              value={password}
            />
            <Pressable
              accessibilityLabel={passwordVisible ? 'Ocultar senha' : 'Exibir senha'}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setPasswordVisible((current) => !current)}
              style={styles.passwordToggle}
            >
              <Text style={styles.passwordToggleText}>{passwordVisible ? 'Ocultar' : 'Exibir'}</Text>
            </Pressable>
          </View>
          <Text style={[styles.fieldMessage, errors.password && styles.error]} accessibilityLiveRegion="polite">
            {errors.password ?? ' '}
          </Text>

          <View style={styles.rememberRow}>
            <Text style={styles.rememberLabel}>Manter-me conectado</Text>
            <Switch
              accessibilityLabel="Manter-me conectado"
              disabled={submitting}
              onValueChange={setRememberMe}
              trackColor={{ false: '#d1d5db', true: '#aab4ff' }}
              thumbColor={rememberMe ? theme.colors.primary : '#f4f4f5'}
              value={rememberMe}
            />
          </View>
          <Text style={styles.securityNote}>
            Ativado: sessão protegida pelo Keychain no iOS ou Keystore no Android.
          </Text>

          <View style={[styles.feedback, feedback ? styles.feedbackVisible : undefined]}>
            <Text style={feedback ? styles.feedbackText : styles.feedbackHidden} accessibilityLiveRegion="assertive">
              {feedback || ' '}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ busy: submitting, disabled: submitting }}
            disabled={submitting}
            onPress={submit}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              submitting && styles.buttonDisabled,
            ]}
          >
            {submitting ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.primaryButtonText}>Entrar</Text>}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: theme.colors.background },
  page: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 36,
    backgroundColor: theme.colors.background,
  },
  logo: { width: 184, height: 66, marginBottom: 34 },
  card: {
    width: '100%',
    maxWidth: 368,
    paddingHorizontal: 22,
    paddingVertical: 26,
    borderRadius: theme.radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e5e7eb',
    backgroundColor: theme.colors.surface,
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.14,
    shadowRadius: 18,
    elevation: 7,
  },
  title: { color: theme.colors.ink, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  profile: { color: theme.colors.secondary, fontSize: 14, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  label: { color: '#4b5563', fontSize: 12, fontWeight: '500', marginBottom: 6 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.field,
    paddingHorizontal: 14,
    color: theme.colors.ink,
    fontSize: 14,
  },
  inputInvalid: { borderColor: theme.colors.error },
  fieldMessage: { minHeight: 21, marginTop: 4, color: 'transparent', fontSize: 11 },
  error: { color: theme.colors.error },
  passwordRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.field,
  },
  passwordInput: { flex: 1, minHeight: 46, paddingHorizontal: 14, color: theme.colors.ink, fontSize: 14 },
  passwordToggle: { minHeight: 46, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  passwordToggleText: { color: theme.colors.primary, fontSize: 12, fontWeight: '600' },
  rememberRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rememberLabel: { color: '#4b5563', fontSize: 12 },
  securityNote: { color: theme.colors.secondary, fontSize: 11, lineHeight: 16, marginBottom: 8 },
  feedback: { minHeight: 44, borderRadius: 7, paddingHorizontal: 10, justifyContent: 'center', marginBottom: 12 },
  feedbackVisible: { backgroundColor: theme.colors.errorBackground, borderWidth: 1, borderColor: '#efc2bd' },
  feedbackText: { color: theme.colors.error, fontSize: 12, lineHeight: 17 },
  feedbackHidden: { color: 'transparent', fontSize: 12 },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.field,
    backgroundColor: theme.colors.primary,
  },
  primaryButtonPressed: { backgroundColor: theme.colors.primaryPressed },
  buttonDisabled: { opacity: 0.7 },
  primaryButtonText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
})
