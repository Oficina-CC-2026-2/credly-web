import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../components/auth/Button'
import { AppPageLayout } from '../sprint3/components/AppPageLayout'
import { approvalService, date, errorMessage, money, statusLabels, type Person, type TripDetail, type TripStatus } from './service'
import './approvals.css'

const columns: TripStatus[] = ['aguardando_aprovacao', 'em_analise', 'aprovada', 'rejeitada']

export function ApprovalBoard() {
  const [trips, setTrips] = useState<TripDetail[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [peopleError, setPeopleError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')

  useEffect(() => {
    let active = true
    approvalService.list().then((items) => approvalService.details(items.filter((trip) => columns.includes(trip.status))))
      .then((items) => { if (active) setTrips(items) })
      .catch((reason: unknown) => { if (active) setError(errorMessage(reason)) })
      .finally(() => { if (active) setLoading(false) })
    approvalService.people().then((items) => { if (active) setPeople(items) })
      .catch(() => { if (active) setPeopleError(true) })
    return () => { active = false }
  }, [attempt])

  function reload() { setLoading(true); setError(''); setPeopleError(false); setAttempt((value) => value + 1) }
  const name = (id: string) => people.find((person) => person.id === id)?.name ?? `Colaborador ${id.slice(0, 8)}`
  const invalidPeriod = Boolean(start && end && start > end)
  const filtered = invalidPeriod ? [] : trips.filter((trip) => (
    `${trip.origin_city} ${name(trip.user_id)}`.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')) &&
    (!start || trip.start_date >= start) && (!end || trip.start_date <= end)
  ))

  return (
    <AppPageLayout eyebrow="Gestão de reembolsos" title="Aprovações" description="Cada viagem, do envio à decisão. Revise os comprovantes e os pontos de atenção do seu time."
      actions={<Button variant="secondary" onClick={() => { if (!loading) reload() }} aria-disabled={loading}>Atualizar</Button>}>
      <div className="approval-toolbar" role="search" aria-label="Filtrar aprovações">
        <label className="approval-search">Buscar viagem ou colaborador<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cidade ou nome do colaborador" type="search" /></label>
        <label>Início do período<input type="date" value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Fim do período<input type="date" value={end} min={start} onChange={(event) => setEnd(event.target.value)} /></label>
        <button className="approval-text-button" onClick={() => { setSearch(''); setStart(''); setEnd('') }}>Limpar filtros</button>
      </div>
      {invalidPeriod && <p role="alert" className="approval-error">A data final deve ser igual ou posterior à inicial.</p>}
      {peopleError && <p role="status" className="approval-note">Não foi possível carregar os nomes. Os colaboradores estão identificados pelo código.</p>}
      {loading ? <p role="status" className="approval-empty">Carregando as viagens do seu time…</p> : error ? (
        <div role="alert" className="approval-error"><p>{error}</p><Button variant="secondary" onClick={reload}>Tentar novamente</Button></div>
      ) : <>
        <p className="approval-count" role="status">{filtered.length} {filtered.length === 1 ? 'viagem encontrada' : 'viagens encontradas'}</p>
        <div className="approval-board">
          {columns.map((status) => {
            const items = filtered.filter((trip) => trip.status === status)
            return <section key={status} className={`approval-column approval-column--${status}`} aria-labelledby={`column-${status}`}>
              <header className="approval-column-heading"><h2 id={`column-${status}`}><span className="approval-dot" aria-hidden="true" />{statusLabels[status]}</h2><span className="approval-column-count">{items.length}</span></header>
              {items.length ? items.map((trip) => {
                const alerts = trip.expenses.filter((expense) => expense.policy_status === 'alerta' || expense.policy_status === 'violacao').length
                return <article className="approval-trip" key={trip.id}>
                  <span className="approval-avatar" aria-hidden="true">{name(trip.user_id).slice(0, 2).toUpperCase()}</span>
                  <p className="approval-person">{name(trip.user_id)}</p>
                  <h3><Link to={`/app/admin/aprovacoes/${trip.id}`}>{trip.origin_city}</Link></h3>
                  <p className="approval-period">{date(trip.start_date)} — {trip.end_date ? date(trip.end_date) : 'Em andamento'}</p>
                  <strong className="approval-total">{money(trip.total)}</strong>
                  <div className="approval-trip-footer"><span>{trip.expenses.length} despesas</span><span className={alerts ? 'approval-badge approval-badge--warning' : 'approval-badge approval-badge--success'}>{alerts ? `${alerts} com alerta` : 'Sem alertas'}</span></div>
                  <Link className="approval-open" to={`/app/admin/aprovacoes/${trip.id}`}>Revisar viagem <span aria-hidden="true">→</span></Link>
                </article>
              }) : <p className="approval-column-empty">Nenhuma viagem nesta etapa.</p>}
            </section>
          })}
        </div>
        <p className="approval-note">Viagens abertas ou encerradas que ainda não foram enviadas para aprovação não entram nesta fila. A etapa “Em análise” aparece quando informada pelo serviço de aprovação.</p>
      </>}
    </AppPageLayout>
  )
}
