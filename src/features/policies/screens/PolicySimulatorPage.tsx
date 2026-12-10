import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { todayIsoDate } from '../../../lib/datetime'
import { categoryService as defaultCategoryService, type CategoryService } from '../../onboarding/categories/category-service'
import type { ExpenseCategory } from '../../onboarding/categories/types'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { userFacingError } from '../../sprint3/error-message'
import { policyService, type PolicyService } from '../services/policy-service'
import { policySimulationService, type PolicySimulationService } from '../simulation/policy-simulation-service'
import { remainingReasons, ruleOutcomeBadge, type PolicySimulationInput, type PolicySimulationResult } from '../simulation/types'
import type { ReimbursementPolicy } from '../types'

type Props = { service?: PolicyService; categories?: CategoryService; simulator?: PolicySimulationService }

// Violações, alertas e motivos como o backend devolve (cada regra violada ou em alerta
// entra só na sua lista) e o veredito de todas as regras da categoria.
function SimulationDetails({ result }: { result: PolicySimulationResult }) {
  const reasons = remainingReasons(result)
  return (
    <>
      {result.violations.length ? <><h3>Violações</h3><ul>{result.violations.map((item) => <li key={item}>{item}</li>)}</ul></> : null}
      {result.warnings.length ? <><h3>Alertas</h3><ul>{result.warnings.map((item) => <li key={item}>{item}</li>)}</ul></> : null}
      {reasons.length ? <><h3>Motivos</h3><ul>{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul></> : null}
      <h3>Regras avaliadas</h3>
      {result.appliedRules.length ? (
        <ul className="simulation-rules">
          {result.appliedRules.map((rule) => <li key={rule.id}><span>{rule.label}</span><span className={ruleOutcomeBadge(rule.outcome)}>{rule.outcome}</span></li>)}
        </ul>
      ) : <p>Esta categoria não tem regras na política selecionada.</p>}
    </>
  )
}
const initial = (): PolicySimulationInput => ({ policyId: '', categoryId: '', amount: '', expenseDate: todayIsoDate(), hasReceipt: false, description: '' })

export function PolicySimulatorPage({ service = policyService, categories: categoryAdapter = defaultCategoryService, simulator = policySimulationService }: Props) {
  const [policies, setPolicies] = useState<ReimbursementPolicy[]>([])
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [form, setForm] = useState(initial)
  const [errors, setErrors] = useState<Partial<Record<keyof PolicySimulationInput, string>>>({})
  const [result, setResult] = useState<PolicySimulationResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const [availablePolicies, availableCategories] = await Promise.all([service.listPolicies(), categoryAdapter.list()])
      setPolicies(availablePolicies); setCategories(availableCategories)
      setForm((current) => ({ ...current, policyId: availablePolicies.find((item) => item.ativa)?.id ?? availablePolicies[0]?.id ?? '', categoryId: availableCategories.find((item) => item.active)?.id ?? '' }))
    } catch (reason) { setError(userFacingError(reason)) }
    finally { setLoading(false) }
  }, [categoryAdapter, service])
  useEffect(() => { const timer = globalThis.setTimeout(() => { void load() }, 0); return () => globalThis.clearTimeout(timer) }, [load])

  function validate() {
    const next: typeof errors = {}
    if (!form.policyId) next.policyId = 'Selecione uma política.'
    if (!form.categoryId) next.categoryId = 'Selecione uma categoria.'
    const normalizedAmount = form.amount.trim().replace(',', '.')
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(normalizedAmount) || Number(normalizedAmount) <= 0) next.amount = 'Informe um valor positivo com até duas casas decimais.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expenseDate)) next.expenseDate = 'Informe uma data válida.'
    if ((form.description?.length ?? 0) > 240) next.description = 'A descrição deve ter no máximo 240 caracteres.'
    setErrors(next)
    return { valid: Object.keys(next).length === 0, amount: normalizedAmount }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const validation = validate()
    if (!validation.valid) return
    setSubmitting(true); setError(''); setResult(null)
    try { setResult(await simulator.simulate({ ...form, amount: validation.amount })) }
    catch (reason) { setError(userFacingError(reason)) }
    finally { setSubmitting(false) }
  }

  function clear() { const next = initial(); next.policyId = policies.find((item) => item.ativa)?.id ?? policies[0]?.id ?? ''; next.categoryId = categories.find((item) => item.active)?.id ?? ''; setForm(next); setResult(null); setError(''); setErrors({}) }

  return (
    <AppPageLayout eyebrow="Políticas" title="Simulador de política" description="Teste uma despesa hipotética sem registrar ou alterar uma despesa real.">
      <FeedbackMessage tone="error">{error}</FeedbackMessage>
      {loading ? <section className="panel-state" aria-busy="true"><p role="status">Preparando o simulador…</p></section> : error && (!policies.length || !categories.length) ? <div className="form-actions"><Button type="button" onClick={() => void load()}>Tentar novamente</Button></div> : (
        <div className="simulator-layout">
          <form className="settings-card simulator-form" onSubmit={(event) => void submit(event)} noValidate>
            <div><p className="section-eyebrow">Cenário hipotético</p><h2>Dados para avaliação</h2><p className="form-intro">A simulação não cria despesa, não consome saldo e não é persistida como reembolso.</p></div>
            <div className="field-group"><label htmlFor="simulation-policy">Política</label><select id="simulation-policy" value={form.policyId} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, policyId: event.target.value }))}><option value="">Selecione</option>{policies.map((policy) => <option key={policy.id} value={policy.id}>{policy.nome} · v{policy.versao}{policy.ativa ? ' · ativa' : ''}</option>)}</select>{errors.policyId ? <p className="field-error" role="alert">{errors.policyId}</p> : null}</div>
            <div className="field-group"><label htmlFor="simulation-category">Categoria</label><select id="simulation-category" value={form.categoryId} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, categoryId: event.target.value }))}><option value="">Selecione</option>{categories.filter((item) => item.active).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>{errors.categoryId ? <p className="field-error" role="alert">{errors.categoryId}</p> : null}</div>
            <div className="simulator-fields"><div className="field-group"><label htmlFor="simulation-amount">Valor em BRL</label><input id="simulation-amount" inputMode="decimal" placeholder="0,00" value={form.amount} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))} />{errors.amount ? <p className="field-error" role="alert">{errors.amount}</p> : null}</div><div className="field-group"><label htmlFor="simulation-date">Data da despesa</label><input id="simulation-date" type="date" value={form.expenseDate} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, expenseDate: event.target.value }))} />{errors.expenseDate ? <p className="field-error" role="alert">{errors.expenseDate}</p> : null}</div></div>
            <div className="field-group"><label className="simulator-check" htmlFor="simulation-receipt"><input id="simulation-receipt" type="checkbox" checked={Boolean(form.hasReceipt)} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, hasReceipt: event.target.checked }))} />Despesa com comprovante anexado</label><small>Marque para testar as regras que exigem comprovante.</small></div>
            <div className="field-group"><label htmlFor="simulation-description">Descrição opcional</label><textarea id="simulation-description" rows={3} maxLength={240} value={form.description} disabled={submitting} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} />{errors.description ? <p className="field-error" role="alert">{errors.description}</p> : null}</div>
            <div className="form-actions"><Button type="button" variant="secondary" disabled={submitting} onClick={clear}>Limpar</Button><Button type="submit" loading={submitting}>Executar simulação</Button></div>
          </form>
          <section className={`simulation-result${result ? ` simulation-result--${result.status}` : ''}`} aria-live="polite" aria-labelledby="simulation-result-title">
            <p className="section-eyebrow">Resultado</p><h2 id="simulation-result-title">{result ? result.status === 'conforme' ? 'Conforme' : result.status === 'alerta' ? 'Alerta' : 'Violação' : 'Aguardando simulação'}</h2>
            {!result ? <p>Preencha o formulário para visualizar a avaliação da política.</p> : <><p className="simulation-result__privacy">Resultado apenas informativo — nada foi persistido.</p><SimulationDetails result={result} /><Button type="button" variant="secondary" onClick={clear}>Nova simulação</Button></>}
          </section>
        </div>
      )}
    </AppPageLayout>
  )
}
