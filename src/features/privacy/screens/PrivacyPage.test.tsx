import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveFile, type DownloadedFile } from '../../../lib/download-file'
import { renderWithAuth } from '../../../test-support/render-with-auth'
import { ApiError, ApiUnavailableError } from '../../auth/services/auth-errors'
import type { PrivacyService } from '../privacy-service'
import { PrivacyPage } from './PrivacyPage'

vi.mock('../../../lib/download-file', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/download-file')>()),
  saveFile: vi.fn(),
}))

const file: DownloadedFile = { blob: new Blob(['{}']), filename: 'credly-dados-user-1.json', contentType: 'application/json' }

function makeService(exportMyData: PrivacyService['exportMyData'] = vi.fn().mockResolvedValue(file)) {
  return { exportMyData: vi.fn(exportMyData) }
}

const button = () => screen.getByRole('button', { name: /Baixar meus dados|Gerando/ })

async function audit() {
  // jsdom não calcula layout/contraste: as cores são conferidas à parte (pares já usados no painel).
  const result = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
    rules: { 'color-contrast': { enabled: false } },
  })
  expect(result.violations.map((violation) => ({ id: violation.id, elements: violation.nodes.map((node) => node.html) }))).toEqual([])
}

describe('/app/privacidade', () => {
  beforeEach(() => { vi.mocked(saveFile).mockReset().mockReturnValue('credly-dados-user-1.json') })
  afterEach(() => vi.clearAllMocks())

  it('explica o que a exportação contém e o que não contém', () => {
    renderWithAuth(<PrivacyPage service={makeService()} />, 'colaborador')

    expect(screen.getByRole('heading', { level: 1, name: 'Meus dados' })).toBeInTheDocument()
    const included = screen.getByRole('region', { name: 'O que vem na exportação' })
    expect(within(included).getByText(/CPF, telefone e chave PIX/)).toBeInTheDocument()
    expect(within(included).getByText(/apenas como referência \(sem o arquivo\)/)).toBeInTheDocument()
    expect(within(included).getByText(/até 10\.000/)).toBeInTheDocument()

    const excluded = screen.getByRole('region', { name: 'O que não vem na exportação' })
    expect(within(excluded).getByText(/texto que a leitura automática \(OCR\) extraiu/)).toBeInTheDocument()
    expect(within(excluded).getByText(/arquivos dos comprovantes/)).toBeInTheDocument()
    expect(within(excluded).getByText(/trilhas de auditoria e os logs/)).toBeInTheDocument()
    expect(within(excluded).getByText(/senha/)).toBeInTheDocument()
  })

  it('avisa que o arquivo é sensível e que cada exportação é auditada', () => {
    renderWithAuth(<PrivacyPage service={makeService()} />, 'financeiro')

    expect(screen.getByText(/dados pessoais sensíveis \(CPF, telefone e chave PIX\)/)).toBeInTheDocument()
    expect(screen.getByText(/Cada exportação fica registrada na auditoria de privacidade/)).toBeInTheDocument()
  })

  it.each(['admin', 'financeiro', 'colaborador'] as const)('o %s baixa os próprios dados e vê o nome do arquivo', async (role) => {
    const service = makeService()
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={service} />, role)

    await user.click(button())

    await waitFor(() => expect(service.exportMyData).toHaveBeenCalledTimes(1))
    expect(saveFile).toHaveBeenCalledWith(file, 'credly-dados.json')
    expect(await screen.findByText(/Arquivo credly-dados-user-1\.json baixado/)).toBeInTheDocument()
    expect(screen.getByText(/Arquivo credly-dados-user-1\.json baixado/).closest('[role="status"]')).not.toBeNull()
    expect(button()).toBeEnabled()
  })

  it('mostra o carregamento e impede um segundo clique enquanto gera o arquivo', async () => {
    let finish!: (value: DownloadedFile) => void
    const service = makeService(() => new Promise<DownloadedFile>((resolve) => { finish = resolve }))
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={service} />, 'colaborador')

    await user.click(button())

    expect(screen.getByRole('button', { name: 'Gerando…' })).toBeDisabled()
    expect(screen.getByText('Gerando o arquivo com os seus dados…')).toBeInTheDocument()
    expect(service.exportMyData).toHaveBeenCalledTimes(1)
    expect(saveFile).not.toHaveBeenCalled()

    finish(file)
    expect(await screen.findByText(/Arquivo credly-dados-user-1\.json baixado/)).toBeInTheDocument()
    expect(screen.queryByText('Gerando o arquivo com os seus dados…')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar meus dados (JSON)' })).toBeEnabled()
  })

  it('explica o 403: conta sem empresa', async () => {
    const service = makeService(vi.fn().mockRejectedValue(new ApiError('Forbidden', 403)))
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={service} />, 'colaborador')

    await user.click(button())

    expect(await screen.findByText(/não está vinculada a uma empresa/)).toBeInTheDocument()
    expect(saveFile).not.toHaveBeenCalled()
    expect(screen.queryByText(/baixado/)).not.toBeInTheDocument()
  })

  it.each([
    ['500', new ApiError('Erro interno do servidor', 500)],
    ['503', new ApiError('O serviço está temporariamente indisponível.', 503)],
    ['sem rede', new ApiUnavailableError()],
  ])('no erro %s diz que nada foi baixado e deixa tentar de novo', async (_name, failure) => {
    const exportMyData = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(file)
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={{ exportMyData }} />, 'admin')

    await user.click(button())

    const alert = await screen.findByText(/Nada foi baixado\./)
    expect(alert.closest('[role="alert"]')).not.toBeNull()
    expect(saveFile).not.toHaveBeenCalled()

    await user.click(button())
    expect(await screen.findByText(/Arquivo credly-dados-user-1\.json baixado/)).toBeInTheDocument()
    expect(screen.queryByText(/Nada foi baixado\./)).not.toBeInTheDocument()
  })

  it('passa na auditoria de acessibilidade em repouso, durante o carregamento e após o sucesso', async () => {
    let finish!: (value: DownloadedFile) => void
    const service = makeService(() => new Promise<DownloadedFile>((resolve) => { finish = resolve }))
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={service} />, 'colaborador')
    await audit()

    await user.click(button())
    await audit()

    finish(file)
    await screen.findByText(/Arquivo credly-dados-user-1\.json baixado/)
    await audit()
  })

  it('passa na auditoria de acessibilidade com a mensagem de erro', async () => {
    const user = userEvent.setup()
    renderWithAuth(<PrivacyPage service={makeService(vi.fn().mockRejectedValue(new ApiError('Erro interno', 500)))} />, 'colaborador')

    await user.click(button())
    await screen.findByText(/Nada foi baixado\./)
    await audit()
  })
})
