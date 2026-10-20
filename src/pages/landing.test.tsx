import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LandingPage } from './LandingPage'

function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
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
})
