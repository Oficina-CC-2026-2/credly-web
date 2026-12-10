import { useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { saveFile } from '../../../lib/download-file'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { privacyExportError } from '../privacy-error'
import { privacyService, type PrivacyService } from '../privacy-service'
import '../privacy.css'

const FALLBACK_NAME = 'credly-dados.json'

// Exportação dos próprios dados pessoais (LGPD, direito de acesso do titular). Vale para admin,
// financeiro e colaborador; super_admin não tem empresa e a rota nem aparece no menu dele.
export function PrivacyPage({ service = privacyService }: { service?: Pick<PrivacyService, 'exportMyData'> }) {
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  async function download() {
    if (busy) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      const filename = saveFile(await service.exportMyData(), FALLBACK_NAME)
      setSuccess(`Arquivo ${filename} baixado. Guarde-o em um local seguro: ele contém dados pessoais sensíveis.`)
    } catch (reason) {
      setError(privacyExportError(reason, 'self'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppPageLayout
      eyebrow="Privacidade"
      title="Meus dados"
      description="Baixe uma cópia dos dados pessoais que o Credly guarda sobre você, como prevê a LGPD."
    >
      <div className="privacy-grid">
        <section className="settings-card" aria-labelledby="privacy-included-title">
          <p className="section-eyebrow">No arquivo</p>
          <h2 id="privacy-included-title">O que vem na exportação</h2>
          <ul className="privacy-list">
            <li>Seu perfil: nome, e-mail, perfil de acesso, CPF, telefone e chave PIX.</li>
            <li>Os convites ligados à sua conta.</li>
            <li>Suas viagens e despesas, com cada comprovante apenas como referência (sem o arquivo) e as correções feitas na leitura automática (OCR).</li>
            <li>As decisões que você tomou como aprovador, se for o seu caso.</li>
            <li>Suas notificações, até 10.000. Se houver mais, o arquivo avisa que foi cortado.</li>
          </ul>
        </section>

        <section className="settings-card" aria-labelledby="privacy-excluded-title">
          <p className="section-eyebrow">Fora do arquivo</p>
          <h2 id="privacy-excluded-title">O que não vem na exportação</h2>
          <ul className="privacy-list">
            <li>O texto que a leitura automática (OCR) extraiu dos comprovantes.</li>
            <li>Os arquivos dos comprovantes (fotos e PDFs).</li>
            <li>As trilhas de auditoria e os logs do sistema.</li>
            <li>A sua senha, nem mesmo em forma protegida (hash).</li>
          </ul>
          <p className="privacy-hint">O próprio arquivo traz essa lista na seção <code>nao_incluido</code>.</p>
        </section>
      </div>

      <section className="settings-card privacy-download" aria-labelledby="privacy-download-title">
        <p className="section-eyebrow">Download</p>
        <h2 id="privacy-download-title">Baixar meus dados</h2>
        <div className="privacy-notice">
          <strong>Cuidado com o arquivo.</strong>
          <p>
            Ele traz dados pessoais sensíveis (CPF, telefone e chave PIX) e não tem senha. Guarde-o em um local
            seguro, não o envie por mensagem e apague-o quando não precisar mais.
          </p>
        </div>
        <p className="privacy-hint">
          Cada exportação fica registrada na auditoria de privacidade da empresa, apenas com identificadores e
          quantidades, nunca com o conteúdo dos seus dados.
        </p>
        <FeedbackMessage tone="info">{busy ? 'Gerando o arquivo com os seus dados…' : ''}</FeedbackMessage>
        <FeedbackMessage tone="success">{success}</FeedbackMessage>
        <FeedbackMessage tone="error">{error}</FeedbackMessage>
        <div className="form-actions">
          <Button
            type="button"
            disabled={busy}
            icon={busy ? <span className="spinner" aria-hidden="true" /> : undefined}
            onClick={() => void download()}
          >
            {busy ? 'Gerando…' : 'Baixar meus dados (JSON)'}
          </Button>
        </div>
      </section>
    </AppPageLayout>
  )
}
