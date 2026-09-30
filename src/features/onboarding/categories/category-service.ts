import { ApiClient } from '../../auth/services/api-client'
import { assertDemoSuccess, demoDelay, isSprint3Demo } from '../../sprint3/service-mode'
import { demoCategories } from './fixtures'
import { categoryFromDto, type CategoryDto, type CategoryWrite, type ExpenseCategory } from './types'

export interface CategoryService {
  list(): Promise<ExpenseCategory[]>
  create(input: CategoryWrite): Promise<ExpenseCategory>
  update(categoryId: string, input: CategoryWrite): Promise<ExpenseCategory>
  setActive(categoryId: string, active: boolean): Promise<ExpenseCategory>
  remove(categoryId: string): Promise<void>
}

type CategoryApi = Pick<ApiClient, 'request'>
export class HttpCategoryService implements CategoryService {
  constructor(private readonly api: CategoryApi = new ApiClient()) {}
  async list() { return (await this.api.request<CategoryDto[]>('/categories', { authenticated: true })).map(categoryFromDto) }
  async create(input: CategoryWrite) { return categoryFromDto(await this.api.request<CategoryDto>('/categories', { method: 'POST', authenticated: true, body: JSON.stringify({ name: input.name.trim() }) })) }
  async update(categoryId: string, input: CategoryWrite) { return categoryFromDto(await this.api.request<CategoryDto>(`/categories/${categoryId}`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ name: input.name.trim() }) })) }
  async setActive(categoryId: string, active: boolean) { return categoryFromDto(await this.api.request<CategoryDto>(`/categories/${categoryId}`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ active }) })) }
  async remove(categoryId: string) { await this.api.request<void>(`/categories/${categoryId}`, { method: 'DELETE', authenticated: true }) }
}

export class MockCategoryService implements CategoryService {
  private categories: ExpenseCategory[]
  constructor(initial: readonly ExpenseCategory[] = demoCategories) { this.categories = initial.map((item) => ({ ...item })) }
  private async ready() { await demoDelay(); assertDemoSuccess() }
  async list() { await this.ready(); return this.categories.map((item) => ({ ...item })) }
  async create(input: CategoryWrite) { await this.ready(); const item = { id: crypto.randomUUID(), name: input.name.trim(), active: true }; this.categories.push(item); return { ...item } }
  async update(categoryId: string, input: CategoryWrite) { return this.change(categoryId, { name: input.name.trim() }) }
  async setActive(categoryId: string, active: boolean) { return this.change(categoryId, { active }) }
  async remove(categoryId: string) { await this.ready(); this.categories = this.categories.filter((item) => item.id !== categoryId) }
  private async change(categoryId: string, patch: Partial<ExpenseCategory>) { await this.ready(); const index = this.categories.findIndex((item) => item.id === categoryId); if (index < 0) throw new Error('Categoria não encontrada.'); this.categories[index] = { ...this.categories[index], ...patch }; return { ...this.categories[index] } }
}

export const categoryService: CategoryService = isSprint3Demo ? new MockCategoryService() : new HttpCategoryService()
