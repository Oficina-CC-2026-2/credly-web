import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { ExpenseRegistrationScreen } from './ExpenseRegistrationScreen'
import type { PendingExpense, PendingExpenseStore } from '../expenses/types'

class MemoryStore implements PendingExpenseStore {
  items: PendingExpense[] = []
  listeners = new Set<(items: PendingExpense[]) => void>()
  async list() { return this.items }
  async save(item: PendingExpense) { this.items.push(item); this.listeners.forEach((x) => x(this.items)) }
  async replace(item: PendingExpense) { this.items = this.items.map((x) => x.localId === item.localId ? item : x) }
  async remove(id: string) { this.items = this.items.filter((x) => x.localId !== id) }
  subscribe(listener: (items: PendingExpense[]) => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
}

it('salva uma despesa local sem inventar resultado de política', async () => {
  const store = new MemoryStore()
  const api = {
    categories: jest.fn(async () => [{ id: 'category', name: 'Alimentação', active: true }]),
    openTrips: jest.fn(async () => [{ id: 'trip', origin_city: 'Recife', start_date: '2026-10-01', status: 'aberta' }]),
  }
  const sync = { start: jest.fn(() => jest.fn()), onResult: jest.fn(() => jest.fn()), flush: jest.fn(async () => {}) }
  render(<ExpenseRegistrationScreen api={api as never} store={store} sync={sync as never} />)

  expect(await screen.findByText('Recife')).toBeTruthy()
  fireEvent.changeText(screen.getByLabelText('Valor da despesa'), '4250')
  fireEvent.changeText(screen.getByLabelText('Data da despesa'), '2026-10-19')
  fireEvent.press(screen.getByText('Salvar despesa'))

  await waitFor(() => expect(store.items).toHaveLength(1))
  expect(store.items[0]).toMatchObject({
    tripId: 'trip', categoryId: 'category', amount: '42.50',
    status: 'aguardando_envio', attempts: 0,
  })
  expect(screen.getByText('Despesa salva como aguardando envio.')).toBeTruthy()
  expect(screen.queryByText(/conforme|alerta|violacao/)).toBeNull()
})
