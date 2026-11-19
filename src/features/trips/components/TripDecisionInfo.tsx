import { useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { formatInstant } from '../../approvals/format'
import type { Trip } from '../../approvals/types'
import { useAuth } from '../../auth/use-auth'
import { userFacingError } from '../../sprint3/error-message'
import { tripService, type TripService } from '../services/trip-service'
import '../trips.css'

type TripDecisionInfoProps = {
  trip: Trip
  // Chamado com a viagem reaberta (status `aberta`) depois do sucesso de POST /trips/{id}/reopen.
  onReopened?: (trip: Trip) => void
  service?: Pick<TripService, 'reopenTrip'>
}

// Resultado da decisão do gestor: motivo da rejeição, quem decidiu e quando, e a ação de
// reabrir uma viagem rejeitada (só o dono pode; o backend responde 403 aos demais).
export function TripDecisionInfo({ trip, onReopened, service = tripService }: TripDecisionInfoProps) {
  const { user } = useAuth()
  const [reopening, setReopening] = useState(false)
  const [error, setError] = useState('')

  const isOwner = Boolean(user && user.id === trip.userId)
  const decidedBy = trip.decidedBy?.name
  const decidedAt = trip.decidedAt ? formatInstant(trip.decidedAt) : null

  async function reopen() {
    setReopening(true)
    setError('')
    try {
      onReopened?.(await service.reopenTrip(trip.id))
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setReopening(false)
    }
  }

  if (trip.status === 'rejeitada') {
    return (
      <section className="trip-decision trip-decision--rejected" aria-label="Decisão da viagem">
        <h3>Viagem rejeitada</h3>
        <p className="trip-decision__reason">
          <strong>Motivo:</strong> {trip.rejectionReason ?? 'não informado'}
        </p>
        {decidedBy || decidedAt ? (
          <p className="trip-decision__meta">
            {decidedBy ? `Por ${decidedBy}` : 'Decisão registrada'}{decidedAt ? ` em ${decidedAt}` : ''}.
          </p>
        ) : null}
        {isOwner ? (
          <>
            <p className="trip-decision__meta">Reabra a viagem para corrigir as despesas e enviá-la de novo.</p>
            <FeedbackMessage tone="error">{error}</FeedbackMessage>
            <Button type="button" loading={reopening} onClick={() => void reopen()}>Reabrir viagem</Button>
          </>
        ) : null}
      </section>
    )
  }

  if (trip.status === 'aprovada') {
    return (
      <section className="trip-decision trip-decision--approved" aria-label="Decisão da viagem">
        <h3>Viagem aprovada</h3>
        {decidedBy || decidedAt ? (
          <p className="trip-decision__meta">
            {decidedBy ? `Por ${decidedBy}` : 'Decisão registrada'}{decidedAt ? ` em ${decidedAt}` : ''}.
          </p>
        ) : null}
      </section>
    )
  }

  // Reaberta: o motivo da última rejeição fica até o novo envio, para o dono saber o que corrigir.
  if (trip.status === 'aberta' && trip.rejectionReason) {
    return (
      <section className="trip-decision trip-decision--rejected" aria-label="Decisão da viagem">
        <h3>Viagem reaberta</h3>
        <p className="trip-decision__reason"><strong>Motivo da rejeição anterior:</strong> {trip.rejectionReason}</p>
      </section>
    )
  }

  if (trip.status === 'aguardando_aprovacao' && trip.submittedAt) {
    return (
      <section className="trip-decision" aria-label="Decisão da viagem">
        <p className="trip-decision__meta">Enviada para aprovação em {formatInstant(trip.submittedAt)}.</p>
      </section>
    )
  }

  return null
}
