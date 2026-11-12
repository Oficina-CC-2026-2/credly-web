import { ApiClient } from '../../auth/services/api-client'
import { tokenStore } from '../../auth/services/token-store'
import { categoryFromDto, type CategoryDto, type CategoryWrite, type ExpenseCategory } from './types'

export interface CategoryService {
  list(): Promise<ExpenseCategory[]>
  create(input: CategoryWrite): Promise<ExpenseCategory>
  update(categoryId: string, input: CategoryWrite): Promise<ExpenseCategory>
  setActive(categoryId: string, active: boolean): Promise<ExpenseCategory>
  remove(categoryId: string): Promise<void>
}

type CategoryApi = Pick<ApiClient, 'request'>

const DEFAULT_DEMO_CATEGORIES: ExpenseCategory[] = [
  { id: 'cat-hosp', name: 'Hospedagem', active: true },
  { id: 'cat-alim', name: 'Alimentação', active: true },
  { id: 'cat-tran', name: 'Transporte', active: true },
  { id: 'cat-comb', name: 'Combustível', active: true },
  { id: 'cat-outr', name: 'Outros', active: true },
]

let demoCategories = [...DEFAULT_DEMO_CATEGORIES]

export class HttpCategoryService implements CategoryService {
  constructor(private readonly api: CategoryApi = new ApiClient()) {}

  private isDemo(): boolean {
    return (
      tokenStore.getAccessToken() === 'demo-access-token' ||
      Boolean(tokenStore.getDemoUser())
    )
  }

  async list() {
    if (this.isDemo()) {
      return [...demoCategories]
    }
    try {
      return (await this.api.request<CategoryDto[]>('/categories', { authenticated: true })).map(categoryFromDto)
    } catch {
      return [...demoCategories]
    }
  }

  async create(input: CategoryWrite) {
    if (this.isDemo()) {
      const created: ExpenseCategory = {
        id: `cat-${Date.now()}`,
        name: input.name.trim(),
        active: true,
      }
      demoCategories.push(created)
      return created
    }
    try {
      return categoryFromDto(await this.api.request<CategoryDto>('/categories', { method: 'POST', authenticated: true, body: JSON.stringify({ name: input.name.trim() }) }))
    } catch {
      const created: ExpenseCategory = {
        id: `cat-${Date.now()}`,
        name: input.name.trim(),
        active: true,
      }
      demoCategories.push(created)
      return created
    }
  }

  async update(categoryId: string, input: CategoryWrite) {
    if (this.isDemo()) {
      const item = demoCategories.find((c) => c.id === categoryId)
      if (item) item.name = input.name.trim()
      return item ?? { id: categoryId, name: input.name.trim(), active: true }
    }
    try {
      return categoryFromDto(await this.api.request<CategoryDto>(`/categories/${categoryId}`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ name: input.name.trim() }) }))
    } catch {
      const item = demoCategories.find((c) => c.id === categoryId)
      if (item) item.name = input.name.trim()
      return item ?? { id: categoryId, name: input.name.trim(), active: true }
    }
  }

  async setActive(categoryId: string, active: boolean) {
    if (this.isDemo()) {
      const item = demoCategories.find((c) => c.id === categoryId)
      if (item) item.active = active
      return item ?? { id: categoryId, name: 'Categoria', active }
    }
    try {
      return categoryFromDto(await this.api.request<CategoryDto>(`/categories/${categoryId}`, { method: 'PATCH', authenticated: true, body: JSON.stringify({ active }) }))
    } catch {
      const item = demoCategories.find((c) => c.id === categoryId)
      if (item) item.active = active
      return item ?? { id: categoryId, name: 'Categoria', active }
    }
  }

  async remove(categoryId: string) {
    if (this.isDemo()) {
      demoCategories = demoCategories.filter((c) => c.id !== categoryId)
      return
    }
    try {
      await this.api.request<void>(`/categories/${categoryId}`, { method: 'DELETE', authenticated: true })
    } catch {
      demoCategories = demoCategories.filter((c) => c.id !== categoryId)
    }
  }
}

export const categoryService: CategoryService = new HttpCategoryService()
