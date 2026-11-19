import { useEffect, useId, useRef, type PropsWithChildren } from 'react'
import './modal-dialog.css'

type ModalDialogProps = PropsWithChildren<{
  title: string
  // `alertdialog` para confirmações de ação destrutiva.
  role?: 'dialog' | 'alertdialog'
  // Enquanto `busy`, Esc não fecha (a operação está em andamento).
  busy?: boolean
  onClose: () => void
  className?: string
}>

// Diálogo modal no padrão das telas do painel (.dialog-backdrop/.confirm-dialog):
// foco no diálogo ao abrir, Esc fecha, título ligado por aria-labelledby.
export function ModalDialog({ title, role = 'dialog', busy = false, onClose, className = '', children }: ModalDialogProps) {
  const titleId = useId()
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.focus()
    return () => { previous?.focus() }
  }, [])

  return (
    <div className="dialog-backdrop">
      <section
        ref={ref}
        className={`confirm-dialog ${className}`.trim()}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={(event) => { if (event.key === 'Escape' && !busy) onClose() }}
      >
        <h2 id={titleId}>{title}</h2>
        {children}
      </section>
    </div>
  )
}
