import { useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { saveFile } from '../../../lib/download-file'
import { todayIsoDate } from '../../../lib/datetime'
import { useAuth } from '../../auth/use-auth'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { paymentService, validateExportOptions, type PaymentService } from '../payment-service'
import { canReadPayments } from '../permissions'
import {
  defaultExportOptions,
  paymentStatusLabels,
  paymentStatuses,
  type ExportFormat,
  type ExportOptions,
  type PaymentStatus,
} from '../types'
import '../export.css'

const separatorOptions: ReadonlyArray<{ value: string; label: string }> = [
  { value: ';', label: 'Ponto e vírgula ( ; ), o padrão do Excel em português' },
  { value: ',', label: 'Vírgula ( , )' },
  { value: '\t', label: 'Tabulação' },
  { value: '|', label: 'Barra vertical ( | )' },
]

const decimalOptions: ReadonlyArray<{ value: ExportOptions['decimalSeparator']; label: string }> = [
  { value: ',', label: 'Vírgula (1234,50)' },
  { value: '.', label: 'Ponto (1234.50)' },
]

// Datas fixas só para validar as opções do CSV sem depender do período.
const ANY_DAY = '2000-01-01'

// Primeiro e último dia do mês de `today` ("AAAA-MM-DD", já em Brasília), como datas puras: sem
// passar por Date em fuso local, que deslocaria o dia.
function monthRange(today: string): { start: string; end: string } {
  const [year, month] = today.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
  return { start: `${prefix}-01`, end: `${prefix}-${String(lastDay).padStart(2, '0')}` }
}

// Exportação das despesas aprovadas para a contabilidade (GET /payments/accounting-export).
// Admin e financeiro baixam; nenhum dos dois opera nada aqui, então não há ação restrita ao financeiro.
export function AccountingExportPage({ service = paymentService }: { service?: Pick<PaymentService, 'exportAccounting'> }) {
  const { user } = useAuth()
  const [initialRange] = useState(() => monthRange(todayIsoDate()))
  const [startDate, setStartDate] = useState(initialRange.start)
  const [endDate, setEndDate] = useState(initialRange.end)
  const [format, setFormat] = useState<ExportFormat>(defaultExportOptions.format)
  const [separator, setSeparator] = useState(defaultExportOptions.separator)
  const [decimalSeparator, setDecimalSeparator] = useState(defaultExportOptions.decimalSeparator)
  const [bom, setBom] = useState(defaultExportOptions.bom)
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [dateError, setDateError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const startRef = useRef<HTMLInputElement>(null)
  const separatorRef = useRef<HTMLSelectElement>(null)

  const options: ExportOptions = {
    startDate,
    endDate,
    format,
    separator,
    decimalSeparator,
    bom,
    ...(paymentStatus ? { paymentStatus } : {}),
  }
  const periodInvalid = !startDate || !endDate || startDate > endDate
  // Conflito de separadores aparece assim que é escolhido, antes de qualquer envio.
  const csvError = format === 'csv' ? validateExportOptions({ ...options, startDate: ANY_DAY, endDate: ANY_DAY }) : null

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setSuccess('')
    setError('')
    if (periodInvalid) {
      setDateError(validateExportOptions(options) ?? 'Informe o período da exportação.')
      startRef.current?.focus()
      return
    }
    setDateError('')
    if (csvError) {
      separatorRef.current?.focus()
      return
    }
    setBusy(true)
    try {
      const file = await service.exportAccounting(options)
      const filename = saveFile(file, `despesas-aprovadas-${startDate}-${endDate}.${format}`)
      setSuccess(`Arquivo ${filename} baixado. Confira a pasta de downloads do navegador.`)
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppPageLayout
      eyebrow="Contabilidade"
      title="Exportação contábil"
      description="Baixe as despesas aprovadas de um período, em CSV ou JSON, para lançar na contabilidade."
    >
      {user && !canReadPayments(user.role) ? (
        <div className="empty-state" role="status">
          <strong>Exportação disponível só para o financeiro e o admin da empresa</strong>
          <p>Seu perfil não tem acesso a esta área.</p>
        </div>
      ) : (
        <section className="settings-card export-card" aria-labelledby="export-title">
          <p className="section-eyebrow">Despesas aprovadas</p>
          <h2 id="export-title">Período e formato</h2>
          <ul className="export-help">
            <li>Entram as despesas não rejeitadas de viagens aprovadas, uma linha por despesa, pela data da despesa (início e fim incluídos).</li>
            <li>O centro de custo é o departamento do colaborador: a empresa ainda não tem cadastro de centros de custo.</li>
            <li>O CNPJ do emitente só vem quando a nota foi lida (OCR ou QR Code). Em despesa digitada sem nota, a coluna fica vazia.</li>
          </ul>

          <form className="export-form" onSubmit={(event) => void submit(event)} noValidate aria-busy={busy}>
            <fieldset className="export-fields" disabled={busy}>
              <div className="export-period">
                <div className="field-group">
                  <label htmlFor="export-start">Data inicial</label>
                  <input
                    id="export-start"
                    ref={startRef}
                    type="date"
                    required
                    value={startDate}
                    onChange={(event) => { setStartDate(event.target.value); setDateError('') }}
                    aria-invalid={Boolean(dateError)}
                    aria-describedby={dateError ? 'export-period-error' : undefined}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="export-end">Data final</label>
                  <input
                    id="export-end"
                    type="date"
                    required
                    value={endDate}
                    onChange={(event) => { setEndDate(event.target.value); setDateError('') }}
                    aria-invalid={Boolean(dateError)}
                    aria-describedby={dateError ? 'export-period-error' : undefined}
                  />
                </div>
              </div>
              {dateError ? <p id="export-period-error" className="field-error" role="alert">{dateError}</p> : null}

              <fieldset className="export-group">
                <legend>Formato do arquivo</legend>
                <div className="export-choices">
                  <label className="export-choice">
                    <input type="radio" name="export-format" value="csv" checked={format === 'csv'} onChange={() => setFormat('csv')} />
                    CSV (planilha)
                  </label>
                  <label className="export-choice">
                    <input type="radio" name="export-format" value="json" checked={format === 'json'} onChange={() => setFormat('json')} />
                    JSON (integração)
                  </label>
                </div>
              </fieldset>

              {format === 'csv' ? (
                <fieldset className="export-group export-csv">
                  <legend>Opções do CSV</legend>
                  <div className="export-period">
                    <div className="field-group">
                      <label htmlFor="export-separator">Separador de colunas</label>
                      <select
                        id="export-separator"
                        ref={separatorRef}
                        value={separator}
                        onChange={(event) => setSeparator(event.target.value)}
                        aria-invalid={Boolean(csvError)}
                        aria-describedby={csvError ? 'export-csv-error' : undefined}
                      >
                        {separatorOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                    </div>
                    <div className="field-group">
                      <label htmlFor="export-decimal">Separador decimal</label>
                      <select
                        id="export-decimal"
                        value={decimalSeparator}
                        onChange={(event) => setDecimalSeparator(event.target.value as ExportOptions['decimalSeparator'])}
                        aria-invalid={Boolean(csvError)}
                        aria-describedby={csvError ? 'export-csv-error' : undefined}
                      >
                        {decimalOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                    </div>
                  </div>
                  {csvError ? <p id="export-csv-error" className="field-error" role="alert">{csvError}</p> : null}
                  <label className="export-choice">
                    <input type="checkbox" checked={bom} onChange={(event) => setBom(event.target.checked)} />
                    Incluir BOM UTF-8 (necessário para o Excel em português mostrar acentos)
                  </label>
                  <small className="export-hint">
                    Textos que começam com =, +, - ou @ recebem um apóstrofo no início, para a planilha não os tratar como fórmula.
                  </small>
                </fieldset>
              ) : (
                <p className="export-hint">
                  No JSON, o valor (<code>amount</code>) vem como texto com ponto decimal. Separadores e BOM só valem para o CSV.
                </p>
              )}

              <div className="field-group export-status">
                <label htmlFor="export-payment-status">Situação do pagamento</label>
                <select
                  id="export-payment-status"
                  value={paymentStatus}
                  onChange={(event) => setPaymentStatus(event.target.value as PaymentStatus | '')}
                >
                  <option value="">Todas</option>
                  {paymentStatuses.map((status) => <option key={status} value={status}>{paymentStatusLabels[status]}</option>)}
                </select>
              </div>
            </fieldset>

            <FeedbackMessage tone="info">{busy ? 'Gerando a exportação… períodos muito grandes podem demorar.' : ''}</FeedbackMessage>
            <FeedbackMessage tone="success">{success}</FeedbackMessage>
            <FeedbackMessage tone="error">{error}</FeedbackMessage>
            <div className="form-actions">
              <Button
                type="submit"
                disabled={busy}
                icon={busy ? <span className="spinner" aria-hidden="true" /> : undefined}
              >
                {busy ? 'Gerando…' : 'Baixar exportação'}
              </Button>
            </div>
          </form>
        </section>
      )}
    </AppPageLayout>
  )
}
