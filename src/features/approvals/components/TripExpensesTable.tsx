import { formatCurrency, formatDate } from '../format'
import type { PolicyStatus, TripDetail } from '../types'

const policyBadge: Record<PolicyStatus, { label: string; className: string }> = {
  conforme: { label: 'Conforme', className: 'status-badge' },
  alerta: { label: 'Alerta', className: 'status-badge status-badge--alerta' },
  violacao: { label: 'Fora da política', className: 'status-badge status-badge--violacao' },
}

export function TripExpensesTable({ detail }: { detail: TripDetail }) {
  if (detail.expenses.length === 0) {
    return <p className="approval-dialog__note">Nenhuma despesa registrada nesta viagem.</p>
  }

  return (
    <table className="approval-expenses">
      <thead>
        <tr>
          <th scope="col">Data</th>
          <th scope="col">Categoria</th>
          <th scope="col">Política</th>
          <th scope="col" className="approval-expenses__amount">Valor</th>
        </tr>
      </thead>
      <tbody>
        {detail.expenses.map((expense) => {
          const badge = expense.policyStatus ? policyBadge[expense.policyStatus] : null
          const showReasons = expense.policyStatus !== null && expense.policyStatus !== 'conforme' && expense.policyReasons.length > 0
          return (
            <tr key={expense.id}>
              <td>{formatDate(expense.date)}</td>
              <td>{expense.categoryName}</td>
              <td>
                {badge ? <span className={badge.className}>{badge.label}</span> : 'Sem avaliação'}
                {showReasons ? (
                  <ul className="approval-expenses__reasons">
                    {expense.policyReasons.map((reason) => <li key={reason}>{reason}</li>)}
                  </ul>
                ) : null}
              </td>
              <td className="approval-expenses__amount">{formatCurrency(expense.amount)}</td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>Total</td>
          <td className="approval-expenses__amount">{formatCurrency(detail.total)}</td>
        </tr>
      </tfoot>
    </table>
  )
}
