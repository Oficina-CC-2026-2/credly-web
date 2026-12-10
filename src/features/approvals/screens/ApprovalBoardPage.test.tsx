import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../../auth/auth-context-definition'
import { ApiError, InvalidCredentialsError } from '../../auth/services/auth-errors'
import type { PaymentService } from '../../payments/payment-service'
import type { TripPayment } from '../../payments/types'
import type { AnalysisStorage } from '../analysis-store'
import { BOARD_STATUS_LIMIT } from '../approval-board'
import type { ApprovalBoardService } from '../services/approval-service'
import type { Trip, TripDetail, TripExpense, TripRisk } from '../types'
import { ApprovalBoardPage } from './ApprovalBoardPage'

const ADMIN_ID = 'admin-1'

function authValue(): AuthContextValue {
  return { user: { id: ADMIN_ID, name: 'Ana Gestora', email: 'admin@empresaa.com', role: 'admin', tenantId: 'tenant-1', tenantName: 'Empresa A' }, tenant: { id: 'tenant-1', name: 'Empresa A' }, role: 'admin', permissions: [], permissionsSource: 'demo-role-fallback', isAuthenticated: true, isLoading: false, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refreshSession: vi.fn(), hasRole: (...roles) => roles.includes('admin'), hasPermission: () => true }
}

function trip(id: string, overrides: Partial<Trip> = {}): Trip {
  return { id, tenantId: 'tenant-1', userId: 'carlos', originCity: 'Brasília', startDate: '2026-10-20', endDate: '2026-10-24', status: 'aguardando_aprovacao', ...overrides }
}

const brasilia = trip('t-brasilia')
const saoPaulo = trip('t-sao-paulo', { userId: 'beatriz', originCity: 'São Paulo', startDate: '2026-10-27', endDate: '2026-10-29' })
const curitiba = trip('t-curitiba', { userId: ADMIN_ID, originCity: 'Curitiba' })
const recife = trip('t-recife', { originCity: 'Recife', status: 'aprovada' })
const belo = trip('t-belo', { userId: 'beatriz', originCity: 'Belo Horizonte', status: 'rejeitada' })
const goiania = trip('t-goiania', { originCity: 'Goiânia', status: 'aberta', endDate: null })
const portoAlegre = trip('t-porto', { tenantId: 'tenant-2', originCity: 'Porto Alegre' })

function detailOf(item: Trip, total = '1455.40'): TripDetail {
  return {
    trip: item,
    total,
    expenses: [
      { id: `${item.id}-1`, date: '2026-10-20', categoryName: 'Hospedagem', amount: '1250.00', policyStatus: 'conforme', policyReasons: [] },
      { id: `${item.id}-2`, date: '2026-10-21', categoryName: 'Alimentação', amount: '120.00', policyStatus: 'alerta', policyReasons: ['Alimentação acima do limite de R$ 80,00'] },
    ],
  }
}

function makeService(overrides: Partial<ApprovalBoardService> = {}): ApprovalBoardService {
  return {
    listTrips: vi.fn().mockResolvedValue([brasilia, saoPaulo, curitiba, recife, belo, goiania, portoAlegre]),
    getTripDetail: vi.fn(async (id: string) => detailOf([brasilia, saoPaulo, curitiba, recife, belo].find((t) => t.id === id) ?? brasilia)),
    listTeamMembers: vi.fn().mockResolvedValue([{ id: 'carlos', name: 'Carlos Souza' }, { id: 'beatriz', name: 'Beatriz Lima' }, { id: ADMIN_ID, name: 'Ana Gestora' }]),
    approveTrip: vi.fn(async (id: string) => ({ ...brasilia, id, status: 'aprovada' as const })),
    rejectTrip: vi.fn(async (id: string) => ({ ...brasilia, id, status: 'rejeitada' as const })),
    readReceiptUrl: vi.fn().mockResolvedValue('https://storage.example/nota.jpg'),
    ...overrides,
  }
}

function memoryStorage(): AnalysisStorage {
  const data = new Map<string, string>()
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value) } }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

type PaymentsFake = Pick<PaymentService, 'loadPaymentIndex'>

// Índice de pagamentos falso: os testes não dependem da API real de /payments.
function makePayments(index: ReadonlyMap<string, TripPayment> = new Map()): PaymentsFake {
  return { loadPaymentIndex: vi.fn().mockResolvedValue(index) }
}

function renderPage(service: ApprovalBoardService, storage: AnalysisStorage = memoryStorage(), payments: PaymentsFake = makePayments()) {
  const ui: ReactNode = <AuthContext.Provider value={authValue()}><MemoryRouter><ApprovalBoardPage service={service} storage={storage} payments={payments} /></MemoryRouter></AuthContext.Provider>
  return render(ui)
}

const column = (title: string) => screen.getByRole('region', { name: title })
const card = (columnTitle: string, city: string) => within(column(columnTitle)).getByRole('button', { name: new RegExp(`Saída de ${city}`) })
const dialog = () => screen.getByRole('dialog')

describe('S5-09 · painel Kanban de aprovação', () => {
  it('distribui as viagens do tenant nas quatro colunas com o nome do colaborador', async () => {
    renderPage(makeService())
    await screen.findByRole('region', { name: 'Aguardando' })

    expect(within(column('Aguardando')).getAllByText('Carlos Souza').length).toBeGreaterThan(0)
    expect(within(column('Aguardando')).getAllByRole('button')).toHaveLength(3)
    expect(within(column('Em análise')).queryAllByRole('button')).toHaveLength(0)
    expect(card('Aprovado', 'Recife')).toBeInTheDocument()
    expect(card('Rejeitado', 'Belo Horizonte')).toBeInTheDocument()
    expect(screen.queryByText(/Goiânia/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Porto Alegre/)).not.toBeInTheDocument()
    expect(within(column('Aguardando')).getByText('3')).toBeInTheDocument()
  })

  it('abrir uma viagem aguardando a leva para Em análise e mostra despesas, política e total', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))

    expect(card('Em análise', 'Brasília')).toBeInTheDocument()
    expect(await within(dialog()).findByText('Hospedagem')).toBeInTheDocument()
    expect(within(dialog()).getByText('Alimentação acima do limite de R$ 80,00')).toBeInTheDocument()
    expect(within(dialog()).getByText(/1\.455,40/)).toBeInTheDocument()
    expect(within(dialog()).getByRole('heading', { name: 'Carlos Souza' })).toBeInTheDocument()
  })

  it('a marcação em análise sobrevive a recarregar a página', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    const first = renderPage(makeService(), storage)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    first.unmount()

    renderPage(makeService(), storage)
    await screen.findByRole('region', { name: 'Em análise' })
    expect(card('Em análise', 'Brasília')).toBeInTheDocument()
  })

  it('a viagem do próprio gestor não pode ser decidida e continua em Aguardando', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Curitiba/ }))

    expect(await within(dialog()).findByText('Você não pode decidir a própria viagem.')).toBeInTheDocument()
    expect(within(dialog()).queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
    expect(card('Aguardando', 'Curitiba')).toBeInTheDocument()
  })

  it('rejeitar exige motivo e envia o motivo sem espaços nas pontas', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de São Paulo/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Rejeitar viagem' }))
    await user.click(within(dialog()).getByRole('button', { name: 'Confirmar rejeição' }))

    expect(within(dialog()).getByText('Informe o motivo da rejeição.')).toBeInTheDocument()
    expect(service.rejectTrip).not.toHaveBeenCalled()

    await user.type(within(dialog()).getByLabelText('Motivo da rejeição'), '  Hospedagem acima do teto  ')
    expect(within(dialog()).queryByText('Informe o motivo da rejeição.')).not.toBeInTheDocument()
    await user.click(within(dialog()).getByRole('button', { name: 'Confirmar rejeição' }))

    await waitFor(() => expect(service.rejectTrip).toHaveBeenCalledWith('t-sao-paulo', 'Hospedagem acima do teto'))
    expect(await screen.findByText('Viagem rejeitada.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('aprovar grava na API e recarrega o quadro', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    vi.mocked(service.listTrips).mockResolvedValue([{ ...brasilia, status: 'aprovada' }, saoPaulo, curitiba, recife, belo])
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))

    expect(service.approveTrip).toHaveBeenCalledWith('t-brasilia')
    expect(await screen.findByText('Viagem aprovada.')).toBeInTheDocument()
    await waitFor(() => expect(card('Aprovado', 'Brasília')).toBeInTheDocument())
    expect(within(column('Em análise')).queryAllByRole('button')).toHaveLength(0)
  })

  it('"Voltar para aguardando" desfaz a marcação', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Voltar para aguardando' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(card('Aguardando', 'Brasília')).toBeInTheDocument()
  })

  it('Esc fecha o detalhe', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('decisão recusada com 409 (outro gestor decidiu antes) avisa e recarrega o quadro', async () => {
    const user = userEvent.setup()
    const service = makeService({ approveTrip: vi.fn().mockRejectedValue(new ApiError('Viagem não está aguardando aprovação', 409)) })
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    vi.mocked(service.listTrips).mockResolvedValue([{ ...brasilia, status: 'aprovada' }])
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))

    expect(await screen.findByText('Viagem não está aguardando aprovação')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(card('Aprovado', 'Brasília')).toBeInTheDocument())
  })

  it('resposta atrasada de uma viagem não aparece no detalhe de outra', async () => {
    const user = userEvent.setup()
    const slow = deferred<TripDetail>()
    const service = makeService({
      getTripDetail: vi.fn((id: string) => id === 't-brasilia' ? slow.promise : Promise.resolve(detailOf(saoPaulo, '1044.90'))),
    })
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: /Saída de São Paulo/ }))
    expect(await within(dialog()).findByText(/1\.044,90/)).toBeInTheDocument()

    await act(async () => { slow.resolve(detailOf(brasilia, '1455.40')) })

    expect(within(dialog()).getByRole('heading', { name: 'Beatriz Lima' })).toBeInTheDocument()
    expect(within(dialog()).getByText(/1\.044,90/)).toBeInTheDocument()
    expect(within(dialog()).queryByText(/1\.455,40/)).not.toBeInTheDocument()
  })

  it('decisão em andamento bloqueia reenvio e não fecha o detalhe de outra viagem', async () => {
    const user = userEvent.setup()
    const pending = deferred<Trip>()
    const service = makeService({ approveTrip: vi.fn(() => pending.promise) })
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))
    await user.keyboard('{Escape}')

    await user.click(card('Em análise', 'Brasília'))
    expect(await within(dialog()).findByText('Enviando a decisão…')).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: /Saída de São Paulo/ }))
    await within(dialog()).findByRole('heading', { name: 'Beatriz Lima' })
    pending.resolve({ ...brasilia, status: 'aprovada' })

    expect(await screen.findByText('Viagem aprovada.')).toBeInTheDocument()
    expect(within(dialog()).getByRole('heading', { name: 'Beatriz Lima' })).toBeInTheDocument()
    expect(service.approveTrip).toHaveBeenCalledTimes(1)
  })

  it('falha inesperada na decisão mostra o erro e libera os botões de novo', async () => {
    const user = userEvent.setup()
    const pending = deferred<Trip>()
    const service = makeService({ approveTrip: vi.fn(() => pending.promise) })
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))
    pending.reject(new ApiError('Não foi possível concluir a solicitação.', 500))

    expect(await within(dialog()).findByText('Não foi possível concluir a solicitação.')).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: 'Aprovar viagem' })).toBeEnabled()
  })

  it('sessão expirada pede um novo login em vez de falar em senha inválida', async () => {
    renderPage(makeService({ listTrips: vi.fn().mockRejectedValue(new InvalidCredentialsError()) }))

    expect(await screen.findByText('Sua sessão expirou. Entre novamente para continuar.')).toBeInTheDocument()
    expect(screen.queryByText('E-mail ou senha inválidos.')).not.toBeInTheDocument()
  })

  it('falha ao carregar mostra o erro e "Atualizar" tenta de novo', async () => {
    const user = userEvent.setup()
    const service = makeService({ listTrips: vi.fn().mockRejectedValueOnce(new ApiError('A API respondeu com erro.', 500)).mockResolvedValue([brasilia]) })
    renderPage(service)

    expect(await screen.findByText('A API respondeu com erro.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Atualizar' }))
    await screen.findByRole('region', { name: 'Aguardando' })
    expect(card('Aguardando', 'Brasília')).toBeInTheDocument()
    expect(screen.queryByText('A API respondeu com erro.')).not.toBeInTheDocument()
  })

  it('sem os nomes da equipe, o card mostra "Colaborador"', async () => {
    renderPage(makeService({ listTeamMembers: vi.fn().mockRejectedValue(new ApiError('Você não tem permissão para realizar esta ação.', 403)) }))
    await screen.findByRole('region', { name: 'Aguardando' })

    expect(within(column('Aguardando')).getAllByText('Colaborador')).toHaveLength(3)
  })

  it('clicar fora do detalhe não fecha o diálogo', async () => {
    const user = userEvent.setup()
    const { container } = renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    await user.click(container.ownerDocument.querySelector('.dialog-backdrop') as HTMLElement)

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('Esc com motivo digitado não descarta o texto', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de São Paulo/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Rejeitar viagem' }))
    await user.type(within(dialog()).getByLabelText('Motivo da rejeição'), 'Sem comprovante')
    await user.keyboard('{Escape}')

    expect(within(dialog()).getByLabelText('Motivo da rejeição')).toHaveValue('Sem comprovante')
  })

  it('mostra quantos caracteres o motivo já tem', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de São Paulo/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Rejeitar viagem' }))
    await user.type(within(dialog()).getByLabelText('Motivo da rejeição'), 'abc')

    expect(within(dialog()).getByText('3 de 500 caracteres')).toBeInTheDocument()
  })

  it('falha ao rejeitar mostra o erro e mantém o motivo digitado', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ rejectTrip: vi.fn().mockRejectedValue(new ApiError('Não foi possível concluir a solicitação.', 500)) }))
    await user.click(await screen.findByRole('button', { name: /Saída de São Paulo/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Rejeitar viagem' }))
    await user.type(within(dialog()).getByLabelText('Motivo da rejeição'), 'Sem comprovante')
    await user.click(within(dialog()).getByRole('button', { name: 'Confirmar rejeição' }))

    expect(await within(dialog()).findByText('Não foi possível concluir a solicitação.')).toBeInTheDocument()
    expect(within(dialog()).getByLabelText('Motivo da rejeição')).toHaveValue('Sem comprovante')
  })

  it('decisão recusada com 404 avisa e recarrega o quadro', async () => {
    const user = userEvent.setup()
    const service = makeService({ approveTrip: vi.fn().mockRejectedValue(new ApiError('Viagem não encontrada', 404)) })
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    vi.mocked(service.listTrips).mockResolvedValue([saoPaulo])
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))

    expect(await screen.findByText('Viagem não encontrada')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: /Saída de Brasília/ })).not.toBeInTheDocument())
  })

  it('a decisão aparece no quadro mesmo se a recarga seguinte falhar', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    vi.mocked(service.listTrips).mockRejectedValue(new ApiError('A API respondeu com erro.', 500))
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))

    expect(await screen.findByText('A API respondeu com erro.')).toBeInTheDocument()
    expect(card('Aprovado', 'Brasília')).toBeInTheDocument()
    expect(within(column('Em análise')).queryAllByRole('button')).toHaveLength(0)
  })

  it('usa o status mais recente do detalhe: viagem já decidida não oferece botões', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ getTripDetail: vi.fn().mockResolvedValue(detailOf({ ...brasilia, status: 'aprovada' })) }))
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))

    expect(await within(dialog()).findByText('Viagem aprovada.')).toBeInTheDocument()
    expect(within(dialog()).queryByRole('button', { name: 'Aprovar viagem' })).not.toBeInTheDocument()
    expect(card('Aprovado', 'Brasília')).toBeInTheDocument()
  })

  it('só marca como em análise depois de carregar o detalhe', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ getTripDetail: vi.fn().mockRejectedValue(new ApiError('A API respondeu com erro.', 500)) }))
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))

    expect(await within(dialog()).findByText('A API respondeu com erro.')).toBeInTheDocument()
    expect(card('Aguardando', 'Brasília')).toBeInTheDocument()
  })

  it('uma lista antiga não sobrescreve a mais recente', async () => {
    const user = userEvent.setup()
    const afterDecision = deferred<Trip[]>()
    const afterRefresh = deferred<Trip[]>()
    const service = makeService()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    vi.mocked(service.listTrips).mockReturnValueOnce(afterDecision.promise).mockReturnValueOnce(afterRefresh.promise)
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))
    await user.click(await screen.findByRole('button', { name: 'Atualizar' }))

    await act(async () => { afterRefresh.resolve([{ ...recife }]) })
    await act(async () => { afterDecision.resolve([{ ...belo }]) })

    await screen.findByRole('region', { name: 'Aprovado' })
    expect(card('Aprovado', 'Recife')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Saída de Belo Horizonte/ })).not.toBeInTheDocument()
  })

  it('ao fechar o detalhe o foco volta para o card', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    await user.click(within(dialog()).getByRole('button', { name: 'Fechar' }))

    expect(card('Em análise', 'Brasília')).toHaveFocus()
  })
})

describe('quadro Kanban · carga por status e filtro de período', () => {
  async function filterPeriod(user: ReturnType<typeof userEvent.setup>, from: string, to: string) {
    if (from) await user.type(screen.getByLabelText('Início a partir de'), from)
    if (to) await user.type(screen.getByLabelText('Início até'), to)
    await user.click(screen.getByRole('button', { name: 'Filtrar' }))
  }

  it('a primeira carga não envia período', async () => {
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })

    expect(service.listTrips).toHaveBeenCalledTimes(1)
    expect(service.listTrips).toHaveBeenCalledWith({})
  })

  it('filtrar por período recarrega o quadro só com as viagens desse período', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })
    vi.mocked(service.listTrips).mockResolvedValue([recife])

    await filterPeriod(user, '2026-10-01', '2026-10-31')

    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-10-31' }))
    await screen.findByRole('region', { name: 'Aprovado' })
    expect(card('Aprovado', 'Recife')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Saída de Brasília/ })).not.toBeInTheDocument()
  })

  it('período com só um limite envia apenas esse limite', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })

    await filterPeriod(user, '2026-10-01', '')

    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ from: '2026-10-01' }))
  })

  it('recusa período invertido sem consultar a API', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })

    await filterPeriod(user, '2026-11-01', '2026-10-01')

    expect(screen.getByText('A data inicial não pode ser depois da final.')).toBeInTheDocument()
    expect(service.listTrips).toHaveBeenCalledTimes(1)
  })

  it('"Limpar" volta a carregar sem período', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })
    await filterPeriod(user, '2026-10-01', '2026-10-31')
    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-10-31' }))
    await screen.findByRole('region', { name: 'Aguardando' })

    await user.click(screen.getByRole('button', { name: 'Limpar' }))

    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({}))
    expect(screen.getByLabelText('Início a partir de')).toHaveValue('')
  })

  it('a recarga depois de uma decisão mantém o período escolhido', async () => {
    const user = userEvent.setup()
    const service = makeService()
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })
    await filterPeriod(user, '2026-10-01', '2026-10-31')
    await waitFor(() => expect(service.listTrips).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-10-31' }))

    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))

    expect(await screen.findByText('Viagem aprovada.')).toBeInTheDocument()
    await waitFor(() => expect(service.listTrips).toHaveBeenCalledTimes(3))
    expect(service.listTrips).toHaveBeenLastCalledWith({ from: '2026-10-01', to: '2026-10-31' })
  })

  it('avisa quando um status volta com a janela cheia e some o aviso com o quadro menor', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: BOARD_STATUS_LIMIT }, (_, index) => trip(`antiga-${index}`, { status: 'aprovada', originCity: `Cidade ${index}` }))
    const service = makeService({ listTrips: vi.fn().mockResolvedValueOnce(many).mockResolvedValue([brasilia]) })
    renderPage(service)

    expect(await screen.findByText(`Cada coluna mostra as ${BOARD_STATUS_LIMIT} viagens mais recentes. Use o período para ver as demais.`)).toBeInTheDocument()

    await filterPeriod(user, '2026-10-01', '')
    await screen.findByRole('button', { name: /Saída de Brasília/ })
    expect(screen.queryByText(/viagens mais recentes/)).not.toBeInTheDocument()
  })
})

describe('S5-09 · ligação com o detalhe da S5-10', () => {
  it('o detalhe leva à tela com as fotos das notas e os dados lidos', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))

    const link = await within(dialog()).findByRole('link', { name: /Ver fotos das notas e dados lidos/ })
    expect(link).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia')
  })

  it('viagem sem despesas não oferece o link', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ getTripDetail: vi.fn(async () => ({ trip: brasilia, total: '0.00', expenses: [] })) }))
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))

    await within(dialog()).findByText('Nenhuma despesa registrada nesta viagem.')
    expect(within(dialog()).queryByRole('link')).not.toBeInTheDocument()
  })
})

describe('S5-09 · comprovantes e auditoria na tabela de despesas', () => {
  const withReceipts: TripDetail = {
    trip: brasilia,
    total: '1500.00',
    expenses: [
      { id: 'e1', date: '2026-10-20', categoryName: 'Hospedagem', amount: '1250.00', status: 'validado', policyStatus: 'conforme', policyReasons: [], hasReceipt: true, ocrStatus: 'concluido', objectKey: 'tenant/receipts/hotel.jpg' },
      { id: 'e2', date: '2026-10-21', categoryName: 'Alimentação', amount: '120.00', status: 'revisar', policyStatus: 'alerta', policyReasons: [], hasReceipt: true, ocrStatus: 'processando', objectKey: 'tenant/receipts/almoco.pdf' },
      { id: 'e3', date: '2026-10-22', categoryName: 'Transporte', amount: '130.00', status: 'validado', policyStatus: 'conforme', policyReasons: [], hasReceipt: false, ocrStatus: null, objectKey: null },
    ],
  }
  const previewDialog = (category: string) => screen.getByRole('dialog', { name: `Nota fiscal: ${category}` })

  async function openTable(service: ApprovalBoardService) {
    const user = userEvent.setup()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    return user
  }

  it('mostra o status da leitura e o atalho da nota só nas despesas com comprovante', async () => {
    await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) }))
    const table = within(dialog()).getByRole('table')

    expect(within(table).getByText('OCR: Concluído')).toBeInTheDocument()
    expect(within(table).getByText('OCR: Processando')).toBeInTheDocument()
    expect(within(table).getAllByRole('button', { name: /^Ver nota de / })).toHaveLength(2)
    expect(within(table).getByText('Sem nota')).toBeInTheDocument()
    const audit = within(table).getByRole('link', { name: 'Auditoria da nota de Hospedagem em 20/10/2026' })
    expect(audit).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia')
  })

  it('despesa com comprovante mas sem status de leitura mostra "Comprovante anexado"', async () => {
    const detail: TripDetail = { ...withReceipts, expenses: [{ ...withReceipts.expenses[0], ocrStatus: null }] }
    await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(detail) }))

    expect(within(within(dialog()).getByRole('table')).getByText('Comprovante anexado')).toBeInTheDocument()
  })

  it('ver a nota pede a foto privada pela chave do comprovante e mostra a imagem', async () => {
    const service = makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) })
    const user = await openTable(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' }))

    const preview = previewDialog('Hospedagem')
    const image = await within(preview).findByRole('img', { name: 'Comprovante de Hospedagem' })
    expect(image).toHaveAttribute('src', 'https://storage.example/nota.jpg')
    expect(service.readReceiptUrl).toHaveBeenCalledWith('tenant/receipts/hotel.jpg')
    expect(within(preview).getByText(/1\.250,00 · 20\/10\/2026/)).toBeInTheDocument()
    expect(within(preview).getByRole('link', { name: /Auditoria completa/ })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia')
  })

  it('nota em PDF vira link para abrir em outra aba, sem tentar exibir como imagem', async () => {
    const service = makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) })
    const user = await openTable(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Alimentação em 21/10/2026' }))

    const link = await within(previewDialog('Alimentação')).findByRole('link', { name: /Abrir comprovante em PDF/ })
    expect(link).toHaveAttribute('href', 'https://storage.example/nota.jpg')
    expect(link).toHaveAttribute('target', '_blank')
    expect(within(previewDialog('Alimentação')).queryByRole('img')).not.toBeInTheDocument()
  })

  it('falha ao abrir a nota mostra o erro e permite tentar de novo', async () => {
    const readReceiptUrl = vi.fn().mockRejectedValueOnce(new ApiError('A API respondeu com erro.', 500)).mockResolvedValue('https://storage.example/nota.jpg')
    const user = await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts), readReceiptUrl }))
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' }))

    const preview = previewDialog('Hospedagem')
    expect(await within(preview).findByText('Não foi possível abrir a nota.')).toBeInTheDocument()
    await user.click(within(preview).getByRole('button', { name: 'Tentar novamente' }))

    expect(await within(preview).findByRole('img', { name: 'Comprovante de Hospedagem' })).toBeInTheDocument()
    expect(readReceiptUrl).toHaveBeenCalledTimes(2)
  })

  it('comprovante sem chave da nota avisa em vez de pedir uma foto', async () => {
    const detail: TripDetail = { ...withReceipts, expenses: [{ ...withReceipts.expenses[0], objectKey: null }] }
    const service = makeService({ getTripDetail: vi.fn().mockResolvedValue(detail) })
    const user = await openTable(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' }))

    expect(within(previewDialog('Hospedagem')).getByText(/não está disponível aqui/)).toBeInTheDocument()
    expect(service.readReceiptUrl).not.toHaveBeenCalled()
  })

  it('Esc fecha só a nota, devolve o foco ao botão e mantém o detalhe da viagem aberto', async () => {
    const user = await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) }))
    const trigger = within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' })
    await user.click(trigger)
    await within(previewDialog('Hospedagem')).findByRole('img')

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog', { name: 'Nota fiscal: Hospedagem' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Carlos Souza' })).toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('clicar fora da nota também a fecha', async () => {
    const user = await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) }))
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' }))
    const preview = previewDialog('Hospedagem')
    await within(preview).findByRole('img')

    await user.click(preview.parentElement as HTMLElement)

    expect(screen.queryByRole('dialog', { name: 'Nota fiscal: Hospedagem' })).not.toBeInTheDocument()
  })

  it('detalhe com a nota aberta não tem violações WCAG 2.1 AA', async () => {
    const user = await openTable(makeService({ getTripDetail: vi.fn().mockResolvedValue(withReceipts) }))
    await user.click(within(dialog()).getByRole('button', { name: 'Ver nota de Hospedagem em 20/10/2026' }))
    await within(previewDialog('Hospedagem')).findByRole('img')

    const result = await axe.run(document.body, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      rules: { 'color-contrast': { enabled: false } },
    })
    expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
  })
})

describe('antifraude no quadro e no detalhe da viagem', () => {
  const pendingRisk: TripRisk = { requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 1 }
  const decidedRisk: TripRisk = { requiresReview: false, expensesToReview: 0, correctedExpenses: 1, alertCount: 1 }
  const cleanExpense: TripExpense = { id: 'e-ok', date: '2026-10-20', categoryName: 'Hospedagem', amount: '120.00', status: 'validado', policyStatus: 'conforme', policyReasons: [], risk: { requiresReview: false, alerts: [], ocr: null, corrections: [] } }
  const correctedExpense: TripExpense = {
    id: 'e-risk',
    date: '2026-10-21',
    categoryName: 'Alimentação',
    amount: '1500.00',
    status: 'revisao_aprovador',
    policyStatus: 'conforme',
    policyReasons: [],
    risk: {
      requiresReview: true,
      alerts: [{ code: 'divergencia_valor', message: 'Valor difere', details: { declared: '1500.00', read: '139.75' } }],
      ocr: { source: 'ocr', amount: '139.75', categoryName: 'Alimentação', date: '2026-10-21', issuerCnpj: '12345678000190', confidence: 0.61, nfceAccessKey: null },
      corrections: [{
        correctedBy: { id: 'carlos', name: 'Carlos Souza' },
        correctedAt: '2026-10-22T15:30:00Z',
        before: { amount: '139.75', categoryName: 'Alimentação', date: '2026-10-21' },
        after: { amount: '1500.00', categoryName: 'Alimentação', date: '2026-10-21' },
      }],
    },
  }
  const riskyDetail = (risk: TripRisk | null = pendingRisk): TripDetail => ({ trip: brasilia, total: '1620.00', expenses: [cleanExpense, correctedExpense], risk })
  const summaries = (entries: [string, TripRisk][] = [['t-brasilia', pendingRisk]]) => vi.fn().mockResolvedValue(new Map(entries))
  const conflict = new ApiError('Há despesa com correção manual ou alerta antifraude sem decisão do gestor; aprove ou rejeite cada uma antes de decidir a viagem', 409)

  async function openBrasilia(service: ApprovalBoardService) {
    const user = userEvent.setup()
    renderPage(service)
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    return user
  }

  it('cartão com risco mostra o selo "Alerta de risco" em texto, com o resumo, e o nome do botão o inclui', async () => {
    renderPage(makeService({ listRiskSummaries: summaries([['t-brasilia', pendingRisk], ['t-recife', pendingRisk]]) }))
    await screen.findByRole('region', { name: 'Aguardando' })

    const flagged = await within(column('Aguardando')).findByRole('button', { name: /Saída de Brasília.*Alerta de risco/ })
    expect(within(flagged).getByText('Alerta de risco')).toBeInTheDocument()
    expect(within(flagged).getByText('1 alerta de risco · 1 despesa corrigida')).toBeInTheDocument()
    expect(flagged).toHaveAttribute('data-trip-id', 't-brasilia')
    // sem risco, sem selo; e viagem já decidida não leva o aviso
    expect(within(column('Aguardando')).getAllByText('Alerta de risco')).toHaveLength(1)
    expect(within(column('Aprovado')).queryByText('Alerta de risco')).not.toBeInTheDocument()
  })

  it('o selo acompanha o cartão para Em análise', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ listRiskSummaries: summaries() }))
    await screen.findByRole('region', { name: 'Aguardando' })
    await user.click(await within(column('Aguardando')).findByRole('button', { name: /Saída de Brasília.*Alerta de risco/ }))
    await within(dialog()).findByText('Hospedagem')

    expect(within(column('Em análise')).getByRole('button', { name: /Saída de Brasília.*Alerta de risco/ })).toBeInTheDocument()
  })

  it('resumo sem sinais não marca o cartão', async () => {
    renderPage(makeService({ listRiskSummaries: summaries([['t-brasilia', { requiresReview: false, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 }]]) }))
    await screen.findByRole('region', { name: 'Aguardando' })
    await waitFor(() => expect(screen.queryByText('Alerta de risco')).not.toBeInTheDocument())
    expect(card('Aguardando', 'Brasília')).toBeInTheDocument()
  })

  it('o quadro funciona quando os indicadores de risco falham, com uma nota discreta', async () => {
    const service = makeService({ listRiskSummaries: vi.fn().mockRejectedValue(new ApiError('Você não tem permissão para realizar esta ação.', 403)) })
    renderPage(service)

    expect(await screen.findByText(/Não foi possível carregar os indicadores de risco/)).toBeInTheDocument()
    expect(service.listRiskSummaries).toHaveBeenCalledTimes(1)
    expect(within(column('Aguardando')).getAllByRole('button')).toHaveLength(3)
    expect(screen.queryByText('Alerta de risco')).not.toBeInTheDocument()
    expect(screen.queryByText('Você não tem permissão para realizar esta ação.')).not.toBeInTheDocument()
  })

  it('o resumo é pedido de novo ao atualizar e depois de uma decisão', async () => {
    const user = userEvent.setup()
    const service = makeService({ listRiskSummaries: summaries() })
    renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })
    expect(service.listRiskSummaries).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Atualizar' }))
    await waitFor(() => expect(service.listRiskSummaries).toHaveBeenCalledTimes(2))

    await screen.findByRole('region', { name: 'Aguardando' })
    await user.click(screen.getByRole('button', { name: /Saída de São Paulo/ }))
    await user.click(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' }))
    await screen.findByText('Viagem aprovada.')
    await waitFor(() => expect(service.listRiskSummaries).toHaveBeenCalledTimes(3))
  })

  it('o detalhe traz o risco mais recente e atualiza o cartão mesmo sem o resumo do quadro', async () => {
    const user = userEvent.setup()
    renderPage(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail()) }))
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')
    await user.keyboard('{Escape}')

    expect(within(column('Em análise')).getByRole('button', { name: /Saída de Brasília.*Alerta de risco/ })).toBeInTheDocument()
  })

  it('o detalhe mostra os sinais da despesa: alertas, CNPJ lido, confiança e antes/depois da correção', async () => {
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail()) }))
    const signals = within(dialog()).getByRole('region', { name: 'Sinais de risco: Alimentação em 21/10/2026' })

    expect(within(signals).getByText(/O valor informado difere do valor da nota/)).toBeInTheDocument()
    expect(within(signals).getByText('12.345.678/0001-90')).toBeInTheDocument()
    expect(within(signals).getByText('61%')).toBeInTheDocument()
    expect(within(signals).getByText(/Corrigida por/)).toHaveTextContent('Corrigida por Carlos Souza em 22/10/2026')
    const diff = within(signals).getByRole('table', { name: /antes e depois da correção feita por Carlos Souza/ })
    expect(within(diff).getByText(/139,75/)).toBeInTheDocument()
    expect(within(diff).getAllByText(/1\.500,00/).length).toBeGreaterThan(0)
    // despesa sem sinais não ganha linha extra nem "Sem sinais de risco" repetido
    expect(within(dialog()).queryByText('Sem sinais de risco')).not.toBeInTheDocument()
    expect(within(dialog()).getAllByRole('region', { name: /^Sinais de risco/ })).toHaveLength(1)
  })

  it('a linha extra ocupa a largura toda da tabela', async () => {
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail()) }))
    const row = within(dialog()).getByRole('region', { name: /^Sinais de risco/ }).closest('td') as HTMLElement

    expect(row).toHaveAttribute('colspan', '6')
  })

  it('rotula o status da despesa, incluindo a correção que espera decisão, e nunca deixa vazio', async () => {
    const detail: TripDetail = {
      trip: brasilia,
      total: '400.00',
      expenses: [
        { ...cleanExpense, id: 'a', categoryName: 'Hospedagem', status: 'revisao_aprovador' },
        { ...cleanExpense, id: 'b', categoryName: 'Transporte', status: 'aprovada' },
        { ...cleanExpense, id: 'c', categoryName: 'Alimentação', status: 'rejeitada' },
        { ...cleanExpense, id: 'd', categoryName: 'Outros', status: 'status_novo_da_api' },
        { ...cleanExpense, id: 'e', categoryName: 'Pedágio', status: undefined },
      ],
    }
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(detail) }))
    const rows = within(within(dialog()).getByRole('table')).getAllByRole('row')
    const statusOf = (category: string) => within(rows.find((row) => within(row).queryByText(category)) as HTMLElement).getAllByRole('cell')[3]

    expect(statusOf('Hospedagem')).toHaveTextContent('Correção para decidir')
    expect(statusOf('Transporte')).toHaveTextContent('Aprovada')
    expect(statusOf('Alimentação')).toHaveTextContent('Rejeitada')
    expect(statusOf('Outros')).toHaveTextContent('Registrada')
    expect(statusOf('Pedágio')).toHaveTextContent('Não informada')
    expect(within(dialog()).queryByText(/desconhecid/i)).not.toBeInTheDocument()
  })

  it('o topo do detalhe resume o risco e leva às despesas pendentes', async () => {
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail()) }))
    const summary = within(dialog()).getByRole('region', { name: 'Resumo de risco da viagem' })

    expect(within(summary).getByText('Alerta de risco')).toBeInTheDocument()
    expect(within(summary).getByText('1 alerta de risco · 1 despesa corrigida')).toBeInTheDocument()
    expect(within(summary).getByText('Decida cada despesa na revisão completa antes de aprovar a viagem')).toBeInTheDocument()
    expect(within(summary).getByRole('link', { name: 'Revisar despesas' })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia#despesas-pendentes')
  })

  it('sem pendência (tudo decidido) o resumo só convida a ver os sinais, sem exigir decisão', async () => {
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail(decidedRisk)) }))
    const summary = within(dialog()).getByRole('region', { name: 'Resumo de risco da viagem' })

    expect(within(summary).queryByText(/Decida cada despesa/)).not.toBeInTheDocument()
    expect(within(summary).getByRole('link', { name: 'Revisar despesas' })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia')
    expect(within(dialog()).getByRole('button', { name: 'Aprovar viagem' })).toBeEnabled()
  })

  it('viagem sem sinais de risco não ganha resumo', async () => {
    await openBrasilia(makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail({ requiresReview: false, expensesToReview: 0, correctedExpenses: 0, alertCount: 0 })) }))

    expect(within(dialog()).queryByRole('region', { name: 'Resumo de risco da viagem' })).not.toBeInTheDocument()
  })

  it('com despesa pendente, "Aprovar viagem" fica desabilitado com explicação e atalho; rejeitar segue livre', async () => {
    const service = makeService({ getTripDetail: vi.fn().mockResolvedValue(riskyDetail()) })
    const user = await openBrasilia(service)
    const approve = within(dialog()).getByRole('button', { name: 'Aprovar viagem' })

    expect(approve).toBeDisabled()
    const explanation = within(dialog()).getByText(/Falta decidir 1 despesa com correção do colaborador ou alerta de risco/)
    expect(approve).toHaveAccessibleDescription(/Falta decidir 1 despesa/)
    expect(within(explanation).getByRole('link', { name: 'Ir para as despesas pendentes' })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia#despesas-pendentes')
    expect(within(dialog()).getByRole('button', { name: 'Rejeitar viagem' })).toBeEnabled()

    await user.click(approve)
    expect(service.approveTrip).not.toHaveBeenCalled()

    await user.click(within(dialog()).getByRole('button', { name: 'Rejeitar viagem' }))
    await user.type(within(dialog()).getByLabelText('Motivo da rejeição'), 'Valor sem comprovação')
    await user.click(within(dialog()).getByRole('button', { name: 'Confirmar rejeição' }))
    await waitFor(() => expect(service.rejectTrip).toHaveBeenCalledWith('t-brasilia', 'Valor sem comprovação'))
  })

  it('a API recusa a aprovação por despesa pendente: o diálogo continua aberto, recarrega o detalhe e leva às pendentes', async () => {
    const getTripDetail = vi.fn()
      .mockResolvedValueOnce(detailOf(brasilia))
      .mockResolvedValue(riskyDetail())
    const service = makeService({ getTripDetail, approveTrip: vi.fn().mockRejectedValue(conflict) })
    const user = await openBrasilia(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))

    const notice = await within(dialog()).findByText('Esta viagem tem despesas com correção do colaborador ou alerta de risco sem decisão.')
    expect(within(notice).getByRole('link', { name: 'Ir para as despesas pendentes' })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia#despesas-pendentes')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    // nada do erro genérico no topo da página, e o quadro não foi recarregado
    expect(screen.queryByText(conflict.message)).not.toBeInTheDocument()
    expect(service.listTrips).toHaveBeenCalledTimes(1)
    // o detalhe foi recarregado e já mostra os sinais
    expect(getTripDetail).toHaveBeenCalledTimes(2)
    expect(await within(dialog()).findByRole('region', { name: 'Resumo de risco da viagem' })).toBeInTheDocument()
    expect(within(dialog()).getByRole('region', { name: /^Sinais de risco: Alimentação/ })).toBeInTheDocument()
    // continua sem aprovar, e o foco vai ao aviso em vez de se perder no botão desabilitado
    expect(within(dialog()).getByRole('button', { name: 'Aprovar viagem' })).toBeDisabled()
    expect(notice).toHaveFocus()
    expect(notice).toHaveAttribute('role', 'alert')
    expect(within(dialog()).getAllByRole('link', { name: 'Ir para as despesas pendentes' })).toHaveLength(1)
  })

  it('a recarga do detalhe após a recusa pode falhar sem derrubar o aviso', async () => {
    const getTripDetail = vi.fn().mockResolvedValueOnce(detailOf(brasilia)).mockRejectedValue(new ApiError('A API respondeu com erro.', 500))
    const user = await openBrasilia(makeService({ getTripDetail, approveTrip: vi.fn().mockRejectedValue(conflict) }))
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))

    expect(await within(dialog()).findByText('Esta viagem tem despesas com correção do colaborador ou alerta de risco sem decisão.')).toBeInTheDocument()
    expect(within(dialog()).getByText('Hospedagem')).toBeInTheDocument()
    expect(screen.queryByText('A API respondeu com erro.')).not.toBeInTheDocument()
  })

  it('o código estável decisao_despesa_pendente decide, mesmo que o texto do detail mude', async () => {
    const getTripDetail = vi.fn()
      .mockResolvedValueOnce(detailOf(brasilia))
      .mockResolvedValue(riskyDetail())
    const coded = new ApiError('Texto reescrito pelo servidor, sem as palavras de antes', 409, undefined, 'decisao_despesa_pendente')
    const service = makeService({ getTripDetail, approveTrip: vi.fn().mockRejectedValue(coded) })
    const user = await openBrasilia(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))

    const notice = await within(dialog()).findByText('Esta viagem tem despesas com correção do colaborador ou alerta de risco sem decisão.')
    expect(within(notice).getByRole('link', { name: 'Ir para as despesas pendentes' })).toHaveAttribute('href', '/app/admin/aprovacoes/t-brasilia#despesas-pendentes')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.queryByText(coded.message)).not.toBeInTheDocument()
    expect(service.listTrips).toHaveBeenCalledTimes(1)
  })

  it('409 de outro gestor (código diferente) continua fechando o diálogo, avisando e recarregando o quadro', async () => {
    const other = new ApiError('Viagem não está aguardando aprovação', 409, undefined, 'viagem_fora_da_fila')
    const service = makeService({ approveTrip: vi.fn().mockRejectedValue(other) })
    const user = await openBrasilia(service)
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))

    expect(await screen.findByText('Viagem não está aguardando aprovação')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(service.listTrips).toHaveBeenCalledTimes(2))
  })

  it('409 de despesa rejeitada (por código ou pelo texto) mantém o diálogo aberto com a mensagem, sem fingir que outro gestor decidiu', async () => {
    for (const rejected of [
      new ApiError('Há despesa rejeitada; rejeite a viagem para o colaborador corrigir', 409, undefined, 'decisao_despesa_rejeitada'),
      new ApiError('Há despesa rejeitada', 409),
    ]) {
      const service = makeService({ approveTrip: vi.fn().mockRejectedValue(rejected) })
      const user = await openBrasilia(service)
      await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))

      expect(await within(dialog()).findByText(rejected.message)).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(service.listTrips).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })

  it('o aviso de pendência some ao fechar e abrir outra viagem', async () => {
    const getTripDetail = vi.fn(async (id: string) => detailOf(id === 't-brasilia' ? brasilia : saoPaulo))
    const user = await openBrasilia(makeService({ getTripDetail, approveTrip: vi.fn().mockRejectedValue(conflict) }))
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar viagem' }))
    await within(dialog()).findByText(/sem decisão\./)
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: /Saída de São Paulo/ }))

    expect(await within(dialog()).findByRole('button', { name: 'Aprovar viagem' })).toBeEnabled()
    expect(within(dialog()).queryByText(/sem decisão\./)).not.toBeInTheDocument()
  })
})

describe('situação de pagamento das viagens aprovadas', () => {
  const index = (...items: TripPayment[]) => new Map(items.map((item) => [item.tripId, item]))
  const payment = (tripId: string, overrides: Partial<TripPayment> = {}): TripPayment => ({
    tripId, ownerId: 'carlos', ownerName: 'Carlos Souza', originCity: 'Recife', total: '1370.00', approvedAt: '2026-10-25T12:00:00Z', approvedByName: 'Ana Gestora',
    paymentStatus: 'pendente', batchId: null, batchStatus: null, paidAt: null, paymentReference: null, paidByName: null, failureReason: null, ...overrides,
  })

  it('o cartão aprovado mostra a situação do pagamento em texto', async () => {
    renderPage(makeService(), memoryStorage(), makePayments(index(payment('t-recife', { paymentStatus: 'em_lote' }))))
    await screen.findByRole('region', { name: 'Aprovado' })

    const approved = await within(column('Aprovado')).findByRole('button', { name: /Saída de Recife.*Pagamento:\s*Em lote/ })
    expect(within(approved).getByText('Em lote')).toBeInTheDocument()
    expect(within(column('Aguardando')).queryByText('Em lote')).not.toBeInTheDocument()
    expect(within(column('Rejeitado')).queryByText(/Pagamento/)).not.toBeInTheDocument()
  })

  it.each([
    ['pendente', 'Pendente'],
    ['em_lote', 'Em lote'],
    ['paga', 'Paga'],
    ['falhou', 'Falhou'],
  ] as const)('rotula a situação "%s" como "%s"', async (status, label) => {
    renderPage(makeService(), memoryStorage(), makePayments(index(payment('t-recife', { paymentStatus: status }))))
    await screen.findByRole('region', { name: 'Aprovado' })

    expect(await within(column('Aprovado')).findByText(label)).toBeInTheDocument()
  })

  it('viagem aprovada fora do índice fica sem selo, e a falha do índice não atrapalha o quadro', async () => {
    const failing: PaymentsFake = { loadPaymentIndex: vi.fn().mockRejectedValue(new ApiError('Você não tem permissão para realizar esta ação.', 403)) }
    renderPage(makeService(), memoryStorage(), failing)

    await screen.findByRole('region', { name: 'Aguardando' })
    expect(failing.loadPaymentIndex).toHaveBeenCalledTimes(1)
    expect(card('Aprovado', 'Recife')).toBeInTheDocument()
    expect(within(column('Aprovado')).queryByText(/Pagamento/)).not.toBeInTheDocument()
    expect(screen.queryByText('Você não tem permissão para realizar esta ação.')).not.toBeInTheDocument()
  })

  it('só consulta pagamentos quando há viagem aprovada no quadro', async () => {
    const payments = makePayments()
    renderPage(makeService({ listTrips: vi.fn().mockResolvedValue([brasilia, belo]) }), memoryStorage(), payments)
    await screen.findByRole('region', { name: 'Aguardando' })

    expect(payments.loadPaymentIndex).not.toHaveBeenCalled()
  })

  it('trocar o objeto do serviço de pagamentos não recarrega o quadro', async () => {
    const service = makeService()
    const view = renderPage(service)
    await screen.findByRole('region', { name: 'Aguardando' })

    view.rerender(<AuthContext.Provider value={authValue()}><MemoryRouter><ApprovalBoardPage service={service} storage={memoryStorage()} payments={makePayments()} /></MemoryRouter></AuthContext.Provider>)
    await act(async () => { await Promise.resolve() })

    expect(service.listTrips).toHaveBeenCalledTimes(1)
  })

  it('o detalhe de uma viagem paga mostra a referência e a data', async () => {
    const user = userEvent.setup()
    renderPage(makeService(), memoryStorage(), makePayments(index(payment('t-recife', { paymentStatus: 'paga', paymentReference: 'PIX-2026-0042', paidAt: '2026-10-27T15:30:00Z' }))))
    await screen.findByRole('region', { name: 'Aprovado' })
    await user.click(await within(column('Aprovado')).findByRole('button', { name: /Saída de Recife/ }))
    const status = await within(dialog()).findByRole('region', { name: 'Situação do pagamento' })

    expect(within(status).getByText('Paga')).toBeInTheDocument()
    expect(within(status).getByText('Referência PIX-2026-0042')).toBeInTheDocument()
    expect(within(status).getByText('Paga em 27/10/2026, 12:30')).toBeInTheDocument()
  })

  it('o detalhe de um pagamento que falhou mostra o motivo', async () => {
    const user = userEvent.setup()
    renderPage(makeService(), memoryStorage(), makePayments(index(payment('t-recife', { paymentStatus: 'falhou', failureReason: 'Conta bancária recusada' }))))
    await screen.findByRole('region', { name: 'Aprovado' })
    await user.click(await within(column('Aprovado')).findByRole('button', { name: /Saída de Recife/ }))
    const status = await within(dialog()).findByRole('region', { name: 'Situação do pagamento' })

    expect(within(status).getByText('Falhou')).toBeInTheDocument()
    expect(within(status).getByText('Motivo da falha: Conta bancária recusada')).toBeInTheDocument()
  })

  it('o detalhe de viagem aprovada sem registro de pagamento só diz que foi aprovada', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await screen.findByRole('region', { name: 'Aprovado' })
    await user.click(await within(column('Aprovado')).findByRole('button', { name: /Saída de Recife/ }))

    expect(await within(dialog()).findByText('Viagem aprovada.')).toBeInTheDocument()
    expect(within(dialog()).queryByRole('region', { name: 'Situação do pagamento' })).not.toBeInTheDocument()
  })

  it('viagem aguardando não mostra pagamento no detalhe', async () => {
    const user = userEvent.setup()
    renderPage(makeService(), memoryStorage(), makePayments(index(payment('t-brasilia', { paymentStatus: 'paga' }))))
    await user.click(await screen.findByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByText('Hospedagem')

    expect(within(dialog()).queryByRole('region', { name: 'Situação do pagamento' })).not.toBeInTheDocument()
  })
})

describe('S6-14 · acessibilidade do Kanban de aprovação', () => {
  async function audit() {
    // jsdom não calcula layout/contraste; as cores são conferidas em accessibility.test.tsx.
    const result = await axe.run(document.body, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      rules: { 'color-contrast': { enabled: false } },
    })
    expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
  }

  it('quadro e detalhe aberto não têm violações WCAG 2.1 AA', async () => {
    const user = userEvent.setup()
    renderPage(makeService())
    await screen.findByRole('region', { name: 'Aguardando' })
    await audit()

    await user.click(screen.getByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByRole('link', { name: /Ver fotos das notas e dados lidos/ })
    await audit()
  })

  it('quadro com selos de risco e pagamento, e detalhe com sinais de risco e aprovação bloqueada, não têm violações', async () => {
    const user = userEvent.setup()
    const risk: TripRisk = { requiresReview: true, expensesToReview: 1, correctedExpenses: 1, alertCount: 1 }
    const detail: TripDetail = {
      trip: brasilia,
      total: '1620.00',
      risk,
      expenses: [
        { id: 'e-ok', date: '2026-10-20', categoryName: 'Hospedagem', amount: '120.00', status: 'validado', policyStatus: 'conforme', policyReasons: [] },
        {
          id: 'e-risk', date: '2026-10-21', categoryName: 'Alimentação', amount: '1500.00', status: 'revisao_aprovador', policyStatus: 'conforme', policyReasons: [], hasReceipt: true, ocrStatus: 'concluido', objectKey: 'k/nota.jpg',
          risk: {
            requiresReview: true,
            alerts: [{ code: 'divergencia_valor', message: 'x', details: { declared: '1500.00', read: '139.75' } }],
            ocr: { source: 'ocr', amount: '139.75', categoryName: 'Alimentação', date: '2026-10-21', issuerCnpj: '12345678000190', confidence: 0.61, nfceAccessKey: null },
            corrections: [{ correctedBy: { id: 'carlos', name: 'Carlos Souza' }, correctedAt: '2026-10-22T15:30:00Z', before: { amount: '139.75', categoryName: 'Alimentação', date: '2026-10-21' }, after: { amount: '1500.00', categoryName: 'Alimentação', date: '2026-10-21' } }],
          },
        },
      ],
    }
    const payments: PaymentsFake = { loadPaymentIndex: vi.fn().mockResolvedValue(new Map([['t-recife', { tripId: 't-recife', paymentStatus: 'paga' } as TripPayment]])) }
    renderPage(makeService({ getTripDetail: vi.fn().mockResolvedValue(detail), listRiskSummaries: vi.fn().mockResolvedValue(new Map([['t-brasilia', risk]])) }), memoryStorage(), payments)
    await screen.findByRole('region', { name: 'Aguardando' })
    await within(column('Aguardando')).findByRole('button', { name: /Saída de Brasília.*Alerta de risco/ })
    await within(column('Aprovado')).findByText('Paga')
    await audit()

    await user.click(screen.getByRole('button', { name: /Saída de Brasília/ }))
    await within(dialog()).findByRole('region', { name: /^Sinais de risco: Alimentação/ })
    await audit()
  })
})
