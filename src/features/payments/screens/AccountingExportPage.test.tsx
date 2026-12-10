import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveFile, type DownloadedFile } from '../../../lib/download-file'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { ApiError } from '../../auth/services/auth-errors'
import type { PaymentService } from '../payment-service'
import { AccountingExportPage } from './AccountingExportPage'

vi.mock('../../../lib/download-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/download-file')>()),
  saveFile: vi.fn(),
}))

const csvFile: DownloadedFile = { blob: new Blob(['cost_center;category\n']), filename: 'despesas-aprovadas-2026-11-01-2026-11-30.csv', contentType: 'text/csv' }

function makeService(exportAccounting: PaymentService['exportAccounting'] = vi.fn().mockResolvedValue(csvFile)) {
  return { exportAccounting: vi.fn(exportAccounting) }
}

function renderExport(service = makeService(), role: 'financeiro' | 'admin' | 'colaborador' = 'financeiro') {
  return { service, ...renderWithAuth(<AccountingExportPage service={service} />, role) }
}

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement
const setDate = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const submitButton = () => screen.getByRole('button', { name: /Baixar exportação|Gerando/ })

async function audit() {
  // jsdom não calcula layout/contraste: as cores são conferidas à parte (pares já usados no painel).
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

describe('/app/financeiro/exportacao', () => {
  beforeEach(() => {
    // Só o relógio: os temporizadores reais seguem funcionando para o userEvent e o findBy.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T15:00:00Z'))
    vi.mocked(saveFile).mockReset().mockReturnValue('despesas-aprovadas-2026-11-01-2026-11-30.csv')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  describe('período padrão', () => {
    it('é o mês corrente, do dia 1 ao último dia', () => {
      renderExport()

      expect(screen.getByRole('heading', { level: 1, name: 'Exportação contábil' })).toBeInTheDocument()
      expect(field('Data inicial')).toHaveValue('2026-11-01')
      expect(field('Data final')).toHaveValue('2026-11-30')
    })

    it('usa o dia de Brasília: às 23h de 30/11 em Brasília ainda é novembro, mesmo já sendo dezembro em UTC', () => {
      vi.setSystemTime(new Date('2026-12-01T02:00:00Z'))
      renderExport()

      expect(field('Data inicial')).toHaveValue('2026-11-01')
      expect(field('Data final')).toHaveValue('2026-11-30')
    })

    it('fecha fevereiro de ano bissexto no dia 29', () => {
      vi.setSystemTime(new Date('2028-02-10T12:00:00Z'))
      renderExport()

      expect(field('Data inicial')).toHaveValue('2028-02-01')
      expect(field('Data final')).toHaveValue('2028-02-29')
    })
  })

  describe('validação do período', () => {
    it('recusa início depois do fim com erro no campo e sem chamar a API', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      setDate('Data inicial', '2026-12-05')
      await user.click(submitButton())

      const alert = (await screen.findByText('A data inicial não pode ser depois da final.')).closest('[role="alert"]')
      expect(alert).not.toBeNull()
      expect(field('Data inicial')).toHaveAttribute('aria-invalid', 'true')
      expect(field('Data final')).toHaveAttribute('aria-invalid', 'true')
      expect(field('Data inicial')).toHaveAccessibleDescription('A data inicial não pode ser depois da final.')
      expect(field('Data inicial')).toHaveFocus()
      expect(service.exportAccounting).not.toHaveBeenCalled()

      setDate('Data inicial', '2026-11-05')
      expect(screen.queryByText('A data inicial não pode ser depois da final.')).not.toBeInTheDocument()
      expect(field('Data inicial')).toHaveAttribute('aria-invalid', 'false')
    })

    it('exige as duas datas', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      setDate('Data final', '')
      await user.click(submitButton())

      expect(await screen.findByText('Informe o período da exportação.')).toBeInTheDocument()
      expect(service.exportAccounting).not.toHaveBeenCalled()
    })

    it('aceita início igual ao fim (um dia só)', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      setDate('Data inicial', '2026-11-10')
      setDate('Data final', '2026-11-10')
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledTimes(1))
    })
  })

  describe('opções enviadas ao serviço', () => {
    it('envia os padrões pt-BR: CSV, ponto e vírgula, vírgula decimal, com BOM e sem filtro de situação', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      expect(field('Separador de colunas')).toHaveValue(';')
      expect(field('Separador decimal')).toHaveValue(',')
      expect(screen.getByRole('checkbox', { name: /Incluir BOM UTF-8/ })).toBeChecked()
      expect(screen.getByRole('radio', { name: /CSV/ })).toBeChecked()
      expect(field('Situação do pagamento')).toHaveValue('')
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledTimes(1))
      expect(service.exportAccounting).toHaveBeenCalledWith({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        format: 'csv',
        separator: ';',
        decimalSeparator: ',',
        bom: true,
      })
    })

    it('envia as opções escolhidas: separador, decimal, BOM desligado e situação do pagamento', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      setDate('Data inicial', '2026-10-01')
      setDate('Data final', '2026-10-31')
      await user.selectOptions(field('Separador de colunas'), '|')
      await user.selectOptions(field('Separador decimal'), '.')
      await user.click(screen.getByRole('checkbox', { name: /Incluir BOM UTF-8/ }))
      await user.selectOptions(field('Situação do pagamento'), 'Em lote')
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledTimes(1))
      expect(service.exportAccounting).toHaveBeenCalledWith({
        startDate: '2026-10-01',
        endDate: '2026-10-31',
        format: 'csv',
        separator: '|',
        decimalSeparator: '.',
        bom: false,
        paymentStatus: 'em_lote',
      })
    })

    it('oferece a tabulação como separador e a envia como caractere de tabulação', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      await user.selectOptions(field('Separador de colunas'), 'Tabulação')
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledTimes(1))
      expect(service.exportAccounting).toHaveBeenCalledWith(expect.objectContaining({ separator: '\t' }))
    })

    it('lista todas as situações de pagamento', () => {
      renderExport()

      expect(within(field('Situação do pagamento')).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['Todas', 'Pendente', 'Em lote', 'Paga', 'Falhou'])
    })
  })

  describe('separadores em conflito', () => {
    it('mostra o erro assim que o separador de colunas fica igual ao decimal e não envia', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      await user.selectOptions(field('Separador de colunas'), ',')

      const alert = (await screen.findByText('O separador de colunas não pode ser igual ao separador decimal.')).closest('[role="alert"]')
      expect(alert).not.toBeNull()
      expect(field('Separador de colunas')).toHaveAttribute('aria-invalid', 'true')
      expect(field('Separador decimal')).toHaveAttribute('aria-invalid', 'true')

      await user.click(submitButton())
      expect(service.exportAccounting).not.toHaveBeenCalled()
      expect(field('Separador de colunas')).toHaveFocus()

      await user.selectOptions(field('Separador decimal'), '.')
      expect(screen.queryByText(/não pode ser igual/)).not.toBeInTheDocument()
      await user.click(submitButton())
      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledWith(expect.objectContaining({ separator: ',', decimalSeparator: '.' })))
    })

    it('não acusa conflito de CSV no JSON', async () => {
      const user = userEvent.setup()
      const { service } = renderExport()

      await user.selectOptions(field('Separador de colunas'), ',')
      await user.click(screen.getByRole('radio', { name: /JSON/ }))
      expect(screen.queryByText(/não pode ser igual/)).not.toBeInTheDocument()
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledWith(expect.objectContaining({ format: 'json' })))
    })
  })

  describe('formato JSON', () => {
    it('esconde as opções do CSV e volta a mostrá-las com as escolhas anteriores', async () => {
      const user = userEvent.setup()
      renderExport()

      await user.selectOptions(field('Separador de colunas'), '|')
      await user.click(screen.getByRole('radio', { name: /JSON/ }))

      expect(screen.queryByLabelText('Separador de colunas')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Separador decimal')).not.toBeInTheDocument()
      expect(screen.queryByRole('checkbox', { name: /BOM/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('group', { name: 'Opções do CSV' })).not.toBeInTheDocument()
      expect(screen.getByText(/No JSON, o valor/)).toBeInTheDocument()
      // O período e a situação continuam valendo.
      expect(field('Data inicial')).toBeInTheDocument()
      expect(field('Situação do pagamento')).toBeInTheDocument()

      await user.click(screen.getByRole('radio', { name: /CSV/ }))
      expect(field('Separador de colunas')).toHaveValue('|')
    })

    it('envia format json e baixa com o nome padrão .json', async () => {
      const user = userEvent.setup()
      const jsonFile: DownloadedFile = { blob: new Blob(['[]']), filename: null, contentType: 'application/json' }
      const { service } = renderExport(makeService(vi.fn().mockResolvedValue(jsonFile)))

      await user.click(screen.getByRole('radio', { name: /JSON/ }))
      await user.click(submitButton())

      await waitFor(() => expect(service.exportAccounting).toHaveBeenCalledWith(expect.objectContaining({ format: 'json', startDate: '2026-11-01', endDate: '2026-11-30' })))
      expect(saveFile).toHaveBeenCalledWith(jsonFile, 'despesas-aprovadas-2026-11-01-2026-11-30.json')
    })
  })

  describe('download', () => {
    it('baixa o arquivo e cita o nome usado, com o nome padrão do CSV como alternativa', async () => {
      const user = userEvent.setup()
      vi.mocked(saveFile).mockReturnValue('contabilidade-novembro.csv')
      const { service } = renderExport()

      await user.click(submitButton())

      const message = await screen.findByText(/Arquivo contabilidade-novembro\.csv baixado/)
      expect(message.closest('[role="status"]')).not.toBeNull()
      expect(service.exportAccounting).toHaveBeenCalledTimes(1)
      expect(saveFile).toHaveBeenCalledWith(csvFile, 'despesas-aprovadas-2026-11-01-2026-11-30.csv')
      expect(submitButton()).toBeEnabled()
    })

    it('apenas baixa quando o arquivo vem só com o cabeçalho ou vazio', async () => {
      const user = userEvent.setup()
      const empty: DownloadedFile = { blob: new Blob([]), filename: 'despesas-aprovadas-2026-11-01-2026-11-30.csv', contentType: 'text/csv' }
      renderExport(makeService(vi.fn().mockResolvedValue(empty)))

      await user.click(submitButton())

      expect(await screen.findByText(/baixado/)).toBeInTheDocument()
      expect(saveFile).toHaveBeenCalledWith(empty, expect.stringMatching(/\.csv$/))
      expect(screen.getAllByRole('alert').every((alert) => alert.textContent?.trim() === '')).toBe(true)
    })

    it('mostra o carregamento, trava o formulário e impede um segundo envio', async () => {
      let finish!: (value: DownloadedFile) => void
      const service = makeService(() => new Promise<DownloadedFile>((resolve) => { finish = resolve }))
      const user = userEvent.setup()
      renderExport(service)

      await user.click(submitButton())

      expect(screen.getByRole('button', { name: 'Gerando…' })).toBeDisabled()
      expect(screen.getByText(/Gerando a exportação/)).toBeInTheDocument()
      expect(field('Data inicial')).toBeDisabled()
      expect(field('Separador de colunas')).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Gerando…' }).closest('form')).toHaveAttribute('aria-busy', 'true')
      fireEvent.submit(screen.getByRole('button', { name: 'Gerando…' }).closest('form')!)
      expect(service.exportAccounting).toHaveBeenCalledTimes(1)
      expect(saveFile).not.toHaveBeenCalled()

      finish(csvFile)
      expect(await screen.findByText(/baixado/)).toBeInTheDocument()
      expect(screen.queryByText(/Gerando a exportação/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Baixar exportação' })).toBeEnabled()
      expect(field('Data inicial')).toBeEnabled()
    })

    it('mostra a mensagem da API no 422 (período ou separador inválido) e não baixa nada', async () => {
      const user = userEvent.setup()
      renderExport(makeService(vi.fn().mockRejectedValue(new ApiError('O separador não pode ser aspas', 422))))

      await user.click(submitButton())

      expect(await screen.findByText('O separador não pode ser aspas')).toBeInTheDocument()
      expect(screen.getByText('O separador não pode ser aspas').closest('[role="alert"]')).not.toBeNull()
      expect(saveFile).not.toHaveBeenCalled()
      expect(screen.queryByText(/baixado/)).not.toBeInTheDocument()
      expect(submitButton()).toBeEnabled()
    })

    it.each([
      [403, 'Apenas financeiro e admin podem exportar'],
      [503, 'O serviço está temporariamente indisponível. Tente novamente em instantes.'],
    ])('mostra o erro %i da API e permite tentar de novo', async (status, message) => {
      const exportAccounting = vi.fn().mockRejectedValueOnce(new ApiError(message, status)).mockResolvedValue(csvFile)
      const user = userEvent.setup()
      renderExport(makeService(exportAccounting))

      await user.click(submitButton())
      expect(await screen.findByText(message)).toBeInTheDocument()

      await user.click(submitButton())
      expect(await screen.findByText(/baixado/)).toBeInTheDocument()
      expect(screen.queryByText(message)).not.toBeInTheDocument()
    })
  })

  describe('apoio e permissão', () => {
    it('explica o que entra, o que é centro de custo e quando o CNPJ vem', () => {
      renderExport()

      expect(screen.getByText(/despesas não rejeitadas de viagens aprovadas, uma linha por despesa/)).toBeInTheDocument()
      expect(screen.getByText(/centro de custo é o departamento do colaborador/)).toBeInTheDocument()
      expect(screen.getByText(/CNPJ do emitente só vem quando a nota foi lida/)).toBeInTheDocument()
      expect(screen.getByRole('checkbox', { name: 'Incluir BOM UTF-8 (necessário para o Excel em português mostrar acentos)' })).toBeInTheDocument()
    })

    it.each(['admin', 'financeiro'] as const)('o %s vê o formulário', (role) => {
      renderExport(makeService(), role)

      expect(submitButton()).toBeEnabled()
    })

    it('outros perfis veem a explicação em vez do formulário', () => {
      renderExport(makeService(), 'colaborador')

      expect(screen.getByText('Exportação disponível só para o financeiro e o admin da empresa')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Baixar exportação' })).not.toBeInTheDocument()
    })
  })

  describe('acessibilidade', () => {
    it('passa na auditoria do axe em CSV, JSON, com erros de campo e após o sucesso', async () => {
      const user = userEvent.setup()
      renderExport()
      await audit()

      await user.selectOptions(field('Separador de colunas'), ',')
      await screen.findByText(/não pode ser igual/)
      await audit()

      await user.selectOptions(field('Separador decimal'), '.')
      setDate('Data inicial', '2026-12-31')
      await user.click(submitButton())
      await screen.findByText('A data inicial não pode ser depois da final.')
      await audit()

      await user.click(screen.getByRole('radio', { name: /JSON/ }))
      await audit()

      setDate('Data inicial', '2026-11-01')
      await user.click(submitButton())
      await screen.findByText(/baixado/)
      await audit()
    })

    it('passa na auditoria do axe com a mensagem de erro da API', async () => {
      const user = userEvent.setup()
      renderExport(makeService(vi.fn().mockRejectedValue(new ApiError('Período inválido', 422))))

      await user.click(submitButton())
      await screen.findByText('Período inválido')
      await audit()
    })
  })
})
