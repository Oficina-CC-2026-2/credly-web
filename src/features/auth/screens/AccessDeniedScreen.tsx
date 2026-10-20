import { Link } from 'react-router-dom'

export function AccessDeniedScreen() {
  return (
    <main className="simple-state">
      <h1>Acesso não permitido</h1>
      <p>Seu perfil não tem acesso a esta área.</p>
      <Link to="/">Voltar ao início</Link>
    </main>
  )
}
