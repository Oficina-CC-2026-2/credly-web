import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AuthProvider } from '../features/auth/AuthProvider'
import { LandingPage } from './LandingPage'

function renderLanding() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('landing page', () => {
  it('apresenta a proposta, navegação e chamadas para ação', () => {
    renderLanding()

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Reembolsos sem complicação.Mais controle, menos burocracia',
    )
    expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Entrar na plataforma' })).toHaveAttribute(
      'href',
      '/login/colaborador',
    )
    expect(screen.getByText('Empresas que confiam no Credly')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
  })

  it('alterna as funcionalidades por perfil com semântica de abas', async () => {
    const user = userEvent.setup()
    renderLanding()

    const adminTab = screen.getByRole('tab', { name: 'Admin/Financeiro' })
    expect(screen.getByRole('tab', { name: 'Colaboradores' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    await user.click(adminTab)

    expect(adminTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Visualize solicitações e aprovações em um único fluxo.'),
    ).toBeInTheDocument()
  })

  it('abre e fecha a navegação compacta de forma acessível', async () => {
    const user = userEvent.setup()
    renderLanding()
    const toggle = screen.getByRole('button', { name: 'Abrir menu' })

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(screen.getByRole('button', { name: 'Fechar menu' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('explica os quatro níveis reais sem criar um papel gestor separado', () => {
    renderLanding()
    const section = screen.getByRole('region', { name: 'Uma plataforma, diferentes níveis de acesso' })

    expect(within(section).getByText('Colaborador')).toBeInTheDocument()
    expect(within(section).getByText('Admin / Gestor')).toBeInTheDocument()
    expect(within(section).getByText('Financeiro')).toBeInTheDocument()
    expect(within(section).getByText('Super Admin')).toBeInTheDocument()
    expect(within(section).getByText(/segue o papel confirmado pela API, que também decide cada acesso/i)).toBeInTheDocument()
    expect(within(section).queryByText(/demonstração/i)).not.toBeInTheDocument()
    expect(within(section).getAllByRole('link')).toHaveLength(4)
  })
})
