import { ApiClient } from '../../auth/services/api-client'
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

export const categoryService: CategoryService = new HttpCategoryService()
