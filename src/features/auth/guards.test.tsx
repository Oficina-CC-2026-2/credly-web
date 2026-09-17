import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from './auth-context-definition'
import { ProtectedRoute } from './components/ProtectedRoute'

function renderGuard(value: AuthContextValue) {
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/protegida']}>
        <Routes>
          <Route path="/login/admin-financeiro" element={<h1>Login administrativo</h1>} />
          <Route path="/acesso-negado" element={<h1>Acesso negado</h1>} />
          <Route path="/protegida" element={<ProtectedRoute roles={['admin']}><h1>Conteúdo privado</h1></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('proteção de rotas', () => {
  it('redireciona visitantes sem sessão para o login', () => {
    renderGuard({ user: null, login: vi.fn(), logout: vi.fn() })
    expect(screen.getByRole('heading', { name: 'Login administrativo' })).toBeInTheDocument()
  })

  it('impede que uma role incompatível veja o conteúdo', () => {
    renderGuard({
      user: {
        id: 'user-1', name: 'Pessoa', email: 'pessoa@empresa.com.br',
        role: 'colaborador', tenantId: 'tenant-1', tenantName: 'Empresa A',
      },
      login: vi.fn(),
      logout: vi.fn(),
    })
    expect(screen.getByRole('heading', { name: 'Acesso negado' })).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo privado')).not.toBeInTheDocument()
  })
})
