import { Button } from '../../../components/auth/Button'
import { policyRuleLabels, type PolicyRule } from '../types'

type PolicyRuleGroupsProps = {
  rules: readonly PolicyRule[]
  busyRuleId?: string | null
  readOnly?: boolean
  categoryNames?: Readonly<Record<string, string>>
  onEdit(rule: PolicyRule): void
  onDelete(rule: PolicyRule): void
}

function formatMoney(value: string | null, unit: string) {
  if (value === null) return 'Não se aplica'
  const text = value.trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return '—'
  const parsed = Number(text)
  if (!Number.isFinite(parsed)) return '—'
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: unit,
  }).format(parsed)
}

function groupRulesByCategory(rules: readonly PolicyRule[]) {
  return rules.reduce<Record<string, PolicyRule[]>>((groups, rule) => {
    groups[rule.category_id] ??= []
    groups[rule.category_id].push(rule)
    return groups
  }, {})
}

export function PolicyRuleGroups({
  rules,
  busyRuleId,
  readOnly = false,
  categoryNames = {},
  onEdit,
  onDelete,
}: PolicyRuleGroupsProps) {
  const groups = groupRulesByCategory(rules)

  if (rules.length === 0) {
    return (
      <div className="empty-state" role="status">
        <strong>Nenhuma regra cadastrada</strong>
        <p>Crie a primeira regra para esta política.</p>
      </div>
    )
  }

  return (
    <div className="rule-groups">
      {Object.entries(groups).map(([categoryId, categoryRules]) => (
        <section className="rule-group" key={categoryId} aria-labelledby={`category-${categoryId}`}>
          <header>
            <p>Categoria</p>
            <h3 id={`category-${categoryId}`}>{categoryNames[categoryId] ?? categoryId}</h3>
            {categoryNames[categoryId] ? <small>{categoryId}</small> : null}
          </header>
          <div className="rule-table-wrapper">
            <table className="rule-table">
              <thead>
                <tr>
                  <th scope="col">Tipo</th>
                  <th scope="col">Valor</th>
                  <th scope="col">Unidade</th>
                  {!readOnly ? <th scope="col"><span className="sr-only">Ações</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {categoryRules.map((rule) => (
                  <tr key={rule.id}>
                    <td>{policyRuleLabels[rule.tipo]}</td>
                    <td>{formatMoney(rule.valor, rule.unidade)}</td>
                    <td>{rule.unidade}</td>
                    {!readOnly ? <td>
                      <div className="table-actions">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => onEdit(rule)}
                          disabled={Boolean(busyRuleId)}
                        >
                          Editar
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => onDelete(rule)}
                          disabled={Boolean(busyRuleId)}
                        >
                          Remover
                        </Button>
                      </div>
                    </td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  )
}
