import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { theme } from '../theme'
import type { ReceiptUploader } from './receipt-service'

export function ReceiptPreview({ objectKey, receipts }: { objectKey: string; receipts: ReceiptUploader }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const pdf = /\.pdf$/i.test(objectKey)

  useEffect(() => {
    let active = true
    receipts.read(objectKey).then((value) => {
      if (active) { setUrl(value); setError(false) }
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [objectKey, receipts, attempt])

  function retry() { setUrl(null); setError(false); setAttempt((value) => value + 1) }

  async function openPdf() {
    try {
      // Renovar o ticket no momento de abrir. A URL nunca é persistida ou registrada.
      await Linking.openURL(await receipts.read(objectKey))
    } catch { setError(true) }
  }

  return (
    <View>
      {error ? (
        <Pressable accessibilityRole="button" onPress={retry} style={styles.action}>
          <Text style={styles.link}>Comprovante indisponível. Tentar novamente</Text>
        </Pressable>
      ) : !url ? <ActivityIndicator accessibilityLabel="Carregando comprovante" color={theme.colors.primary} /> : pdf ? (
        <Pressable accessibilityRole="button" onPress={() => void openPdf()} style={styles.action}>
          <Text style={styles.link}>Abrir comprovante PDF</Text>
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" accessibilityLabel="Ampliar comprovante" onPress={() => setExpanded(true)} style={styles.thumbnailRow}>
          <Image source={{ uri: url }} style={styles.thumbnail} resizeMode="contain" onError={() => setError(true)} accessibilityLabel="Miniatura da nota fiscal" />
          <Text style={styles.link}>Ver comprovante</Text>
        </Pressable>
      )}
      <Modal visible={expanded} onRequestClose={() => setExpanded(false)} animationType="fade">
        <SafeAreaView style={styles.viewer}>
          <Text accessibilityRole="header" style={styles.title}>Comprovante da despesa</Text>
          {url && !error ? <Image source={{ uri: url }} style={styles.fullImage} resizeMode="contain" onError={() => setError(true)} accessibilityLabel="Nota fiscal ampliada" /> : (
            <Pressable accessibilityRole="button" onPress={retry} style={styles.action}><Text style={styles.link}>Renovar acesso ao comprovante</Text></Pressable>
          )}
          <Pressable accessibilityRole="button" onPress={() => setExpanded(false)} style={styles.action}><Text style={styles.link}>Fechar comprovante</Text></Pressable>
        </SafeAreaView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  thumbnailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  thumbnail: { width: 64, height: 64, borderRadius: 8, backgroundColor: '#f4f5fb' },
  action: { minHeight: 48, padding: 12, justifyContent: 'center' },
  link: { color: theme.colors.primary, fontWeight: '600', fontSize: 14 },
  viewer: { flex: 1, padding: 20, gap: 16, backgroundColor: '#fff' },
  fullImage: { flex: 1, width: '100%' },
  title: { color: theme.colors.ink, fontSize: 20, fontWeight: '700' },
})
