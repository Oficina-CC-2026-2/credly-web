export type ExpenseCategory = { id: string; name: string; active: boolean }
export type CategoryWrite = { name: string }
export type CategoryDto = { id: string; name: string; active: boolean }
export function categoryFromDto(dto: CategoryDto): ExpenseCategory { return { ...dto } }
