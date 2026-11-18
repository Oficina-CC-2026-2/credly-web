import { useEffect } from 'react'

// S6-14 · WCAG 2.4.2: cada tela informa o próprio título na aba do navegador.
// Ao sair da tela, o título anterior volta, para nenhuma outra tela herdar um nome errado.
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} | Credly`
    return () => { document.title = previous }
  }, [title])
}
