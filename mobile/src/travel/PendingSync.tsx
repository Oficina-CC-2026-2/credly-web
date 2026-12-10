import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { isLocalTripId, type OfflineQueue, type PendingOperation, type QueueOwner } from '../offline/types'
import { money, shortDate } from './format'
import { Button, styles } from './ui'

/** Pendências do aparelho da pessoa logada; a lista se atualiza a cada mudança da fila. */
export function usePendingOperations(queue: OfflineQueue | undefined, owner: QueueOwner) {
  const [items, setItems] = useState<PendingOperation[]>([])
  const { userId, tenantId } = owner

  useEffect(() => {
    if (!queue) return undefined
    const current = { userId, tenantId }
    let active = true
    queue.list(current).then((list) => { if (active) setItems(list) }).catch(() => undefined)
    const unsubscribe = queue.subscribe(current, (next) => { if (active) setItems(next) })
    return () => {
      active = false
      unsubscribe()
    }
  }, [queue, userId, tenantId])

  return items
}

/**
 * Chama `onDrained` quando algum item que estava na fila deixou de estar (enviado ao servidor ou
 * descartado). Compara ids, não o tamanho: um item que sai enquanto outro entra na mesma
 * atualização também conta, o que a comparação por tamanho não via.
 */
export function useQueueDrained(items: PendingOperation[], onDrained: () => void) {
  const known = useRef(new Set(items.map((item) => item.localId)))
  useEffect(() => {
    const current = new Set(items.map((item) => item.localId))
    const left = [...known.current].some((id) => !current.has(id))
    known.current = current
    if (left) onDrained()
  }, [items, onDrained])
}

function describe(item: PendingOperation) {
  return item.kind === 'trip'
    ? `viagem de ${item.originCity}`
    : `despesa de ${money(item.amount)} em ${item.tripLabel}`
}

/** Rótulo e orientação de recusas conhecidas do servidor; as demais mostram só o motivo dele. */
const FAILURE_COPY = {
  'duplicate-receipt': { title: 'Nota fiscal repetida', hint: '' },
  'future-date': {
    title: 'Data da despesa no futuro',
    hint: ' Tente de novo quando essa data chegar ou descarte a despesa e registre-a com a data correta.',
  },
} as const

function ItemRow({ item, blockedBy, busy, onRetry, onDiscard }: {
  item: PendingOperation
  blockedBy: PendingOperation | null
  busy: boolean
  onRetry(): void
  onDiscard(): void
}) {
  const [confirming, setConfirming] = useState(false)
  const failed = item.status === 'failed'
  // Foto recusada pelo servidor: tentar de novo reenviaria o mesmo arquivo inválido.
  const receiptRejected = item.kind === 'expense' && item.receiptRejected === true
  const failure = item.kind === 'expense' && item.failure ? FAILURE_COPY[item.failure] : null
  const label = describe(item)

  return (
    <View style={{ gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#dfe3f8' }}>
      <Text style={styles.cardTitle}>{item.kind === 'trip' ? `Viagem: ${item.originCity}` : `Despesa: ${money(item.amount)}`}</Text>
      <Text style={styles.body}>
        {item.kind === 'trip'
          ? `Início: ${shortDate(item.startDate)}`
          : `${item.categoryName} · ${shortDate(item.expenseDate)} · ${item.tripLabel}${item.receipt || item.objectKey ? ' · com nota' : ''}`}
      </Text>
      {failed && failure ? <Text style={styles.cardTitle}>{failure.title}</Text> : null}
      {failed ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          Não foi enviada: {item.lastError ?? 'o servidor recusou o envio.'}
          {receiptRejected ? ' Descarte esta despesa e registre-a de novo com outra foto.' : ''}
          {failure?.hint ?? ''}
        </Text>
      ) : blockedBy ? (
        <Text style={styles.warning}>Espera a viagem de {blockedBy.kind === 'trip' ? blockedBy.originCity : 'origem'} ser enviada.</Text>
      ) : (
        <Text style={styles.warning}>
          Aguardando conexão para enviar.{item.attempts > 0 && item.lastError ? ` Última tentativa: ${item.lastError}` : ''}
        </Text>
      )}
      {failed ? (
        <View style={{ gap: 8 }}>
          {receiptRejected ? null : <Button label={`Tentar novamente: ${label}`} onPress={onRetry} disabled={busy} secondary />}
          {confirming ? (
            <View style={styles.notice}>
              <Text style={styles.warning}>
                Descartar esta {item.kind === 'trip' ? 'viagem e as despesas ligadas a ela' : 'despesa'}? Os dados e a foto guardados no aparelho serão apagados.
              </Text>
              <Button label={`Confirmar descarte: ${label}`} onPress={() => { setConfirming(false); onDiscard() }} disabled={busy} />
              <Button label="Manter" onPress={() => setConfirming(false)} secondary />
            </View>
          ) : (
            <Button label={`Descartar: ${label}`} onPress={() => setConfirming(true)} disabled={busy} secondary />
          )}
        </View>
      ) : null}
    </View>
  )
}

/**
 * Lista o que ainda está só no aparelho: aguardando rede, ou recusado pelo servidor
 * (conflito, dado inválido). Nada some sem a pessoa ver: itens recusados ficam aqui até
 * serem reenviados ou descartados.
 */
export function PendingSyncCard({ items, queue, owner, tripId }: {
  items: PendingOperation[]
  queue: OfflineQueue
  owner: QueueOwner
  /** Limita a lista às despesas de uma viagem (tela de detalhe). */
  tripId?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const visible = tripId ? items.filter((item) => item.kind === 'expense' && item.tripId === tripId) : items
  if (visible.length === 0) return null

  const failed = visible.filter((item) => item.status === 'failed').length
  const waiting = visible.length - failed

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível concluir a operação. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View accessibilityLabel="Pendências de sincronização" style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>Pendências de envio ({visible.length})</Text>
      <Text accessibilityLiveRegion="polite" style={styles.body}>
        {waiting > 0 ? `${waiting} aguardando conexão` : ''}{waiting > 0 && failed > 0 ? ' · ' : ''}{failed > 0 ? `${failed} com problema` : ''}
      </Text>
      {visible.map((item) => (
        <ItemRow
          key={item.localId}
          item={item}
          busy={busy}
          blockedBy={item.kind === 'expense' && isLocalTripId(item.tripId)
            ? items.find((candidate) => candidate.localId === item.tripId && candidate.status === 'failed') ?? null
            : null}
          onRetry={() => void run(() => queue.retry(owner, item.localId))}
          onDiscard={() => void run(() => queue.discard(owner, item.localId))}
        />
      ))}
      {waiting > 0 ? (
        <Button label={busy ? 'Sincronizando...' : 'Sincronizar agora'} onPress={() => void run(() => queue.flush(owner))} disabled={busy} secondary />
      ) : null}
      {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
    </View>
  )
}
