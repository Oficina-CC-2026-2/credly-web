import { useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { userFacingError } from '../../sprint3/error-message'
import { CSV_MAX_BYTES, type UserAdminService } from '../services/user-admin-service'
import type { ImportResult } from '../types'

type CsvImportCardProps = {
  service: UserAdminService
  onImported: (result: ImportResult) => void
}

export function CsvImportCard({ service, onImported }: CsvImportCardProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [importing, setImporting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (importing) return
    setError(''); setResult(null)
    if (!file) { setFileError('Escolha um arquivo CSV.'); return }
    if (file.size > CSV_MAX_BYTES) { setFileError('O arquivo CSV não pode exceder 2 MB.'); return }
    setFileError('')
    setImporting(true)
    try {
      const outcome = await service.importCsv(file)
      setResult(outcome)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      onImported(outcome)
    } catch (reason) {
      setError(userFacingError(reason))
    } finally {
      setImporting(false)
    }
  }

  return (
    <section className="settings-card" aria-labelledby="csv-import-title">
      <p className="section-eyebrow">Convites em massa</p>
      <h2 id="csv-import-title">Importar usuários por CSV</h2>
      <p className="form-intro">
        O arquivo precisa ter as colunas <code>nome</code>, <code>email</code> e <code>role</code>
        (<code>admin</code>, <code>financeiro</code> ou <code>user</code>) e até 2 MB. Cada linha aceita recebe um convite por e-mail.
      </p>
      <form className="inline-form" onSubmit={(event) => void submit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="csv-file">Arquivo CSV</label>
          <input
            id="csv-file"
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => { setFile(event.target.files?.[0] ?? null); setFileError('') }}
            aria-invalid={Boolean(fileError)}
            aria-describedby={fileError ? 'csv-file-error' : undefined}
            disabled={importing}
          />
          {fileError ? <p id="csv-file-error" className="field-error" role="alert">{fileError}</p> : null}
        </div>
        <Button type="submit" loading={importing}>Importar CSV</Button>
      </form>
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      {result ? (
        <div className="csv-result" role="status">
          <p>
            <strong>{result.acceptedCount}</strong> {result.acceptedCount === 1 ? 'linha aceita' : 'linhas aceitas'} de {result.totalRows}
            {result.rejectedCount > 0 ? ` · ${result.rejectedCount} ${result.rejectedCount === 1 ? 'rejeitada' : 'rejeitadas'}` : ''}.
          </p>
          {result.rejected.length > 0 ? (
            <div className="rule-table-wrapper">
              <table className="rule-table">
                <caption className="sr-only">Linhas rejeitadas do CSV</caption>
                <thead><tr><th scope="col">Linha</th><th scope="col">E-mail</th><th scope="col">Motivo</th></tr></thead>
                <tbody>
                  {result.rejected.map((row) => (
                    <tr key={`${row.line}-${row.email}`}>
                      <td>{row.line}</td>
                      <td>{row.email || '—'}</td>
                      <td>{row.reasons.join('; ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
