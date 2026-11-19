import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import { AppPageLayout } from '../../sprint3/components/AppPageLayout'
import { FeatureContractNotice } from '../../sprint3/components/FeatureContractNotice'
import { userFacingError } from '../../sprint3/error-message'
import { PolicyRuleGroups } from '../components/PolicyRuleGroups'
import { RuleForm } from '../components/RuleForm'
import { policyService, type PolicyService } from '../services/policy-service'
import type { PolicyRule, PolicyRuleWrite, ReimbursementPolicy } from '../types'
import { toRulePatch } from '../validation'
import { categoryService as defaultCategoryService, type CategoryService } from '../../onboarding/categories/category-service'
import type { ExpenseCategory } from '../../onboarding/categories/types'

type PoliciesPageProps = {
  service?: PolicyService
  categoryService?: CategoryService
}

function formatDate(value: string) {
  const [year, month, day] = value.split('-')
  return year && month && day ? `${day}/${month}/${year}` : value
}

export function PoliciesPage({ service = policyService, categoryService = defaultCategoryService }: PoliciesPageProps) {
  const [policies, setPolicies] = useState<ReimbursementPolicy[]>([])
  const [selectedPolicyId, setSelectedPolicyId] = useState('')
  const [rules, setRules] = useState<PolicyRule[]>([])
  const [loadingPolicies, setLoadingPolicies] = useState(true)
  const [loadingRules, setLoadingRules] = useState(false)
  const [pageError, setPageError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<PolicyRule | null>(null)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<PolicyRule | null>(null)
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null)
  const [categories, setCategories] = useState<ExpenseCategory[]>([])
  const [categoryContractUnavailable, setCategoryContractUnavailable] = useState(false)
  const deleteDialogRef = useRef<HTMLElement>(null)

  const selectedPolicy = useMemo(
    () => policies.find((policy) => policy.id === selectedPolicyId) ?? null,
    [policies, selectedPolicyId],
  )
  const selectedPolicyIsHistorical = Boolean(selectedPolicy && !selectedPolicy.ativa)
  const canMutateSelectedPolicy = Boolean(selectedPolicy && !selectedPolicyIsHistorical)

  const loadRules = useCallback(async (policyId: string) => {
    setLoadingRules(true)
    setPageError('')
    try {
      setRules(await service.listRules(policyId))
    } catch (error) {
      setPageError(userFacingError(error))
      setRules([])
    } finally {
      setLoadingRules(false)
    }
  }, [service])

  const loadPolicies = useCallback(async (preferredPolicyId?: string) => {
    setLoadingPolicies(true)
    setPageError('')
    try {
      const nextPolicies = await service.listPolicies()
      setPolicies(nextPolicies)
      const nextId = (
        preferredPolicyId && nextPolicies.some((item) => item.id === preferredPolicyId)
          ? preferredPolicyId
          : nextPolicies.find((item) => item.ativa)?.id ?? nextPolicies[0]?.id ?? ''
      )
      setSelectedPolicyId(nextId)
      if (!nextId) setRules([])
      return nextId
    } catch (error) {
      setPageError(userFacingError(error))
      setPolicies([])
      setSelectedPolicyId('')
      setRules([])
      return ''
    } finally {
      setLoadingPolicies(false)
    }
  }, [service])

  useEffect(() => {
    const timer = globalThis.setTimeout(() => { void loadPolicies() }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [loadPolicies])

  useEffect(() => {
    let active = true
    void categoryService.list().then((items) => { if (active) setCategories(items) }).catch(() => { if (active) setCategoryContractUnavailable(true) })
    return () => { active = false }
  }, [categoryService])

  useEffect(() => {
    if (!selectedPolicyId) return undefined
    const timer = globalThis.setTimeout(() => { void loadRules(selectedPolicyId) }, 0)
    return () => globalThis.clearTimeout(timer)
  }, [loadRules, selectedPolicyId])

  useEffect(() => {
    if (deleteTarget) deleteDialogRef.current?.focus()
  }, [deleteTarget])

  function openCreateForm() {
    setEditingRule(null)
    setFormError('')
    setFormOpen(true)
  }

  function openEditForm(rule: PolicyRule) {
    setEditingRule(rule)
    setFormError('')
    setFormOpen(true)
  }

  async function saveRule(input: PolicyRuleWrite) {
    if (!selectedPolicy) return
    setSubmitting(true)
    setFormError('')
    setFeedback('')
    try {
      const saved = editingRule
        ? await service.updateRule(selectedPolicy.id, editingRule.id, toRulePatch(editingRule, input))
        : await service.createRule(selectedPolicy.id, input)
      setFormOpen(false)
      setEditingRule(null)
      setFeedback(editingRule ? 'Regra atualizada em uma nova versão da política.' : 'Regra criada com sucesso.')
      const selectedId = await loadPolicies(saved.policy_id)
      // Um policy_id novo dispara o efeito que carrega suas regras; se o backend
      // não versionar a mutação, recarregamos explicitamente o mesmo id.
      if (selectedId && selectedId === selectedPolicyId) await loadRules(selectedId)
    } catch (error) {
      setFormError(userFacingError(error))
    } finally {
      setSubmitting(false)
    }
  }

  async function confirmDelete() {
    if (!selectedPolicy || !deleteTarget) return
    const target = deleteTarget
    setBusyRuleId(target.id)
    setFeedback('')
    setPageError('')
    try {
      await service.deleteRule(selectedPolicy.id, target.id)
      setDeleteTarget(null)
      setFeedback('Regra removida. A política vigente foi versionada pelo servidor quando necessário.')
      const selectedId = await loadPolicies()
      if (selectedId && selectedId === selectedPolicyId) await loadRules(selectedId)
    } catch (error) {
      setPageError(userFacingError(error))
    } finally {
      setBusyRuleId(null)
    }
  }

  return (
    <AppPageLayout
      eyebrow="Regras"
      title="Políticas de reembolso"
      description="Consulte versões e administre as regras da política do seu tenant."
      actions={canMutateSelectedPolicy ? (
        <Button type="button" onClick={openCreateForm} disabled={loadingRules || formOpen}>
          Nova regra
        </Button>
      ) : null}
    >
      {categoryContractUnavailable ? <FeatureContractNotice
        title="Categorias ainda sem catálogo na API"
        items={['As regras são agrupadas pelo category_id real.', 'Nenhum nome de categoria é inventado pelo frontend.']}
      >
        O contrato atual de políticas já está disponível, mas o backend ainda não publica endpoints de categorias.
      </FeatureContractNotice> : null}

      <FeedbackMessage tone="success">{feedback}</FeedbackMessage>
      <FeedbackMessage tone="error">{pageError}</FeedbackMessage>

      {loadingPolicies ? (
        <section className="panel-state" aria-busy="true"><p role="status">Carregando políticas…</p></section>
      ) : policies.length === 0 ? (
        <section className="empty-state" role="status">
          <strong>Nenhuma política disponível</strong>
          <p>A criação da política inicial pertence ao onboarding do backend. Quando ela existir, aparecerá aqui.</p>
        </section>
      ) : (
        <>
          <section className="policy-picker" aria-labelledby="policy-picker-title">
            <div>
              <p className="section-eyebrow">Versões disponíveis</p>
              <h2 id="policy-picker-title">Política selecionada</h2>
            </div>
            <label htmlFor="policy-select">Versão da política</label>
            <select
              id="policy-select"
              value={selectedPolicyId}
              onChange={(event) => {
                setFeedback('')
                setSelectedPolicyId(event.target.value)
              }}
              disabled={loadingRules || submitting}
            >
              {policies.map((policy) => (
                <option key={policy.id} value={policy.id}>
                  {policy.nome} · v{policy.versao}{policy.ativa ? ' · ativa' : ''}
                </option>
              ))}
            </select>
          </section>

          {selectedPolicy ? (
            <section className={`policy-summary${selectedPolicy.ativa ? ' policy-summary--active' : ''}`} aria-label="Resumo da política">
              <div>
                <span className="status-badge">
                  {selectedPolicy.ativa ? 'Ativa' : selectedPolicyIsHistorical ? 'Histórica' : 'Rascunho'}
                </span>
                <h2>{selectedPolicy.nome}</h2>
              </div>
              <dl>
                <div><dt>Versão</dt><dd>{selectedPolicy.versao}</dd></div>
                <div><dt>Vigente desde</dt><dd>{formatDate(selectedPolicy.vigente_desde)}</dd></div>
              </dl>
            </section>
          ) : null}

          {selectedPolicyIsHistorical ? (
            <FeatureContractNotice title="Versão histórica somente leitura">
              O backend preserva o histórico e responde 409 a alterações nesta versão. Selecione a política ativa para criar, editar ou remover regras.
            </FeatureContractNotice>
          ) : null}

          {formOpen ? (
            <RuleForm
              key={editingRule?.id ?? 'new-rule'}
              rule={editingRule}
              submitting={submitting}
              serverError={formError}
              onCancel={() => {
                setFormOpen(false)
                setEditingRule(null)
                setFormError('')
              }}
              onSubmit={saveRule}
              categories={categories}
            />
          ) : null}

          <section className="policy-rules" aria-labelledby="policy-rules-title">
            <div className="section-heading">
              <div>
                <p className="section-eyebrow">Configuração</p>
                <h2 id="policy-rules-title">Regras por categoria</h2>
              </div>
              {loadingRules ? <span role="status">Atualizando…</span> : null}
            </div>
            {loadingRules ? (
              <div className="panel-state" aria-busy="true"><p>Carregando regras…</p></div>
            ) : (
              <PolicyRuleGroups
                rules={rules}
                busyRuleId={busyRuleId}
                readOnly={selectedPolicyIsHistorical}
                categoryNames={Object.fromEntries(categories.map((category) => [category.id, category.name]))}
                onEdit={openEditForm}
                onDelete={setDeleteTarget}
              />
            )}
          </section>
        </>
      )}

      {deleteTarget ? (
        <div className="dialog-backdrop">
          <section
            ref={deleteDialogRef}
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-rule-title"
            aria-describedby="delete-rule-description"
            tabIndex={-1}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !busyRuleId) setDeleteTarget(null)
            }}
          >
            <h2 id="delete-rule-title">Remover esta regra?</h2>
            <p id="delete-rule-description">
              O servidor poderá criar uma nova versão da política para preservar o histórico.
            </p>
            <div className="form-actions">
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)} disabled={Boolean(busyRuleId)}>
                Cancelar
              </Button>
              <Button type="button" loading={busyRuleId === deleteTarget.id} onClick={() => void confirmDelete()}>
                Confirmar remoção
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </AppPageLayout>
  )
}
