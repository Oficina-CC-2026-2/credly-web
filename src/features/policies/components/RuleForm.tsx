import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/auth/Button'
import { FeedbackMessage } from '../../../components/auth/FeedbackMessage'
import {
  policyRuleLabels,
  policyRuleTypes,
  type PolicyRule,
  type PolicyRuleWrite,
} from '../types'
import { toRuleWrite, validateRuleForm, type RuleFormValues } from '../validation'
import type { ExpenseCategory } from '../../onboarding/categories/types'

type RuleFormProps = {
  rule?: PolicyRule | null
  submitting: boolean
  serverError?: string
  onCancel(): void
  onSubmit(input: PolicyRuleWrite): Promise<void> | void
  categories?: readonly ExpenseCategory[]
}

function initialValues(rule?: PolicyRule | null): RuleFormValues {
  return {
    categoryId: rule?.category_id ?? '',
    type: rule?.tipo ?? 'limite_por_despesa',
    value: rule?.valor ?? '',
  }
}

export function RuleForm({
  rule,
  submitting,
  serverError,
  onCancel,
  onSubmit,
  categories = [],
}: RuleFormProps) {
  const [values, setValues] = useState(() => initialValues(rule))
  const [errors, setErrors] = useState<ReturnType<typeof validateRuleForm>>({})
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [rule])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const nextErrors = validateRuleForm(values)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return
    await onSubmit(toRuleWrite(values))
  }

  const valueDisabled = values.type === 'categoria_nao_reembolsavel'

  return (
    <section className="rule-form-card" aria-labelledby="rule-form-title">
      <h2 id="rule-form-title" ref={headingRef} tabIndex={-1}>
        {rule ? 'Editar regra' : 'Nova regra'}
      </h2>
      <p>
        A categoria é informada pelo identificador real enquanto o backend não publica o catálogo de categorias.
      </p>
      <form onSubmit={(event) => void handleSubmit(event)} noValidate>
        <div className="field-group">
          <label htmlFor="rule-category">ID da categoria</label>
          {categories.length > 0 ? <select id="rule-category" value={values.categoryId} onChange={(event) => setValues((current) => ({ ...current, categoryId: event.target.value }))} aria-invalid={Boolean(errors.categoryId)} aria-describedby={errors.categoryId ? 'rule-category-error' : 'rule-category-help'} disabled={submitting}><option value="">Selecione uma categoria</option>{categories.filter((item) => item.active || item.id === values.categoryId).map((item) => <option key={item.id} value={item.id}>{item.name}{item.active ? '' : ' (inativa)'}</option>)}</select> : <input id="rule-category" value={values.categoryId} onChange={(event) => setValues((current) => ({ ...current, categoryId: event.target.value }))} aria-invalid={Boolean(errors.categoryId)} aria-describedby={errors.categoryId ? 'rule-category-error' : 'rule-category-help'} autoComplete="off" disabled={submitting} />}
          <small id="rule-category-help">{categories.length > 0 ? 'Categorias disponíveis para o tenant.' : 'UUID retornado pelo cadastro de categorias.'}</small>
          {errors.categoryId ? <p id="rule-category-error" className="field-error" role="alert">{errors.categoryId}</p> : null}
        </div>

        <div className="field-group">
          <label htmlFor="rule-type">Tipo</label>
          <select
            id="rule-type"
            value={values.type}
            onChange={(event) => setValues((current) => ({
              ...current,
              type: event.target.value as RuleFormValues['type'],
              value: event.target.value === 'categoria_nao_reembolsavel' ? '' : current.value,
            }))}
            disabled={submitting}
          >
            {policyRuleTypes.map((type) => (
              <option key={type} value={type}>{policyRuleLabels[type]}</option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="rule-value">Valor em BRL</label>
          <input
            id="rule-value"
            inputMode="decimal"
            placeholder="0.00"
            value={valueDisabled ? '' : values.value}
            onChange={(event) => setValues((current) => ({ ...current, value: event.target.value }))}
            disabled={submitting || valueDisabled}
            aria-invalid={Boolean(errors.value)}
            aria-describedby={errors.value ? 'rule-value-error' : 'rule-value-help'}
          />
          <small id="rule-value-help">
            {valueDisabled ? 'Este tipo não aceita valor.' : 'Use ponto ou vírgula e até duas casas decimais.'}
          </small>
          {errors.value ? <p id="rule-value-error" className="field-error" role="alert">{errors.value}</p> : null}
        </div>

        <FeedbackMessage tone="error">{serverError}</FeedbackMessage>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancelar
          </Button>
          <Button type="submit" loading={submitting}>
            {rule ? 'Salvar nova versão' : 'Criar regra'}
          </Button>
        </div>
      </form>
    </section>
  )
}
