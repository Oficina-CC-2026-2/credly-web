import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { userFacingError } from '../../sprint3/error-message'
import { categoryService, type CategoryService } from './category-service'
import type { ExpenseCategory } from './types'

export function CategoryManager({ service = categoryService, compact = false, onReady }: { service?: CategoryService; compact?: boolean; onReady?(ready: boolean): void }) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<ExpenseCategory | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [validation, setValidation] = useState('')
  const [removeTarget, setRemoveTarget] = useState<ExpenseCategory | null>(null)
  const dialogRef = useRef<HTMLElement>(null)

  const load = useCallback(async () => { setLoading(true); setError(''); try { const items = await service.list(); setCategories(items); onReady?.(items.some((item) => item.active)) } catch (reason) { setError(userFacingError(reason)); onReady?.(false) } finally { setLoading(false) } }, [onReady, service])
  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])
  useEffect(() => { if (removeTarget) dialogRef.current?.focus() }, [removeTarget])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const normalized = name.trim().replace(/\s+/g, ' ')
    if (normalized.length < 2 || normalized.length > 100) { setValidation('Informe um nome entre 2 e 100 caracteres.'); return }
    setBusyId(editing?.id ?? 'new'); setError(''); setSuccess('')
    try {
      const saved = editing ? await service.update(editing.id, { name: normalized }) : await service.create({ name: normalized })
      setCategories((items) => { const next = editing ? items.map((item) => item.id === saved.id ? saved : item) : [...items, saved]; onReady?.(next.some((item) => item.active)); return next })
      setName(''); setEditing(null); setSuccess(`Categoria ${editing ? 'atualizada' : 'adicionada'} com sucesso.`)
    } catch (reason) { setError(userFacingError(reason)) } finally { setBusyId(null) }
  }

  async function toggle(category: ExpenseCategory) {
    setBusyId(category.id); setError(''); setSuccess('')
    try { const saved = await service.setActive(category.id, !category.active); setCategories((items) => { const next = items.map((item) => item.id === saved.id ? saved : item); onReady?.(next.some((item) => item.active)); return next }); setSuccess(`Categoria ${saved.active ? 'ativada' : 'desativada'}.`) }
    catch (reason) { setError(userFacingError(reason)) } finally { setBusyId(null) }
  }

  async function remove() {
    if (!removeTarget) return
    const category = removeTarget
    setBusyId(category.id); setError(''); setSuccess('')
    try { await service.remove(category.id); setCategories((items) => { const next = items.filter((item) => item.id !== category.id); onReady?.(next.some((item) => item.active)); return next }); setSuccess('Categoria removida.'); setRemoveTarget(null) }
    catch (reason) { setError(userFacingError(reason)) } finally { setBusyId(null) }
  }

  return (
    <section className={compact ? 'embedded-manager' : 'settings-card'} aria-labelledby="category-manager-title">
      <div><p className="section-eyebrow">Classificação</p><h3 id="category-manager-title">Categorias de despesas</h3></div>
      <form className="inline-form" onSubmit={(event) => void submit(event)} noValidate><div className="field-group"><label htmlFor="category-name">Nome da categoria</label><input id="category-name" value={name} disabled={Boolean(busyId)} aria-invalid={Boolean(validation)} onChange={(event) => { setName(event.target.value); setValidation('') }} />{validation ? <p className="field-error" role="alert">{validation}</p> : null}</div><Button type="submit" loading={busyId === (editing?.id ?? 'new')}>{editing ? 'Salvar categoria' : 'Adicionar categoria'}</Button>{editing ? <Button type="button" variant="secondary" onClick={() => { setEditing(null); setName('') }}>Cancelar</Button> : null}</form>
      <FeedbackMessage tone="success">{success}</FeedbackMessage><FeedbackMessage tone="error">{error}</FeedbackMessage>
      {loading ? <div className="panel-state" aria-busy="true"><p role="status">Carregando categorias…</p></div> : categories.length === 0 ? <div className="empty-state" role="status"><strong>Nenhuma categoria</strong><p>Adicione a primeira categoria para configurar as políticas.</p></div> : <ul className="category-list">{categories.map((category) => <li key={category.id}><div><strong>{category.name}</strong><span>{category.active ? 'Ativa' : 'Inativa'}</span></div><div className="table-actions"><Button type="button" variant="secondary" disabled={Boolean(busyId)} onClick={() => { setEditing(category); setName(category.name) }}>Editar</Button><Button type="button" variant="secondary" loading={busyId === category.id} onClick={() => void toggle(category)}>{category.active ? 'Desativar' : 'Ativar'}</Button><Button type="button" variant="secondary" disabled={Boolean(busyId)} onClick={() => setRemoveTarget(category)}>Remover</Button></div></li>)}</ul>}
      {removeTarget ? <div className="dialog-backdrop"><section ref={dialogRef} className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="remove-category-title" tabIndex={-1} onKeyDown={(event) => { if (event.key === 'Escape' && !busyId) setRemoveTarget(null) }}><h2 id="remove-category-title">Remover {removeTarget.name}?</h2><p>A categoria será removida da configuração. Políticas existentes podem continuar referenciando seu identificador.</p><div className="form-actions"><Button type="button" variant="secondary" disabled={Boolean(busyId)} onClick={() => setRemoveTarget(null)}>Cancelar</Button><Button type="button" loading={busyId === removeTarget.id} onClick={() => void remove()}>Confirmar remoção</Button></div></section></div> : null}
    </section>
  )
}
