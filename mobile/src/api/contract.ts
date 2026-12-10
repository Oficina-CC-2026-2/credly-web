import type { components, paths } from './generated'

/**
 * Tipos do contrato do backend (mobile/openapi/credly-server.json), ligados às rotas
 * que o app chama. Os serviços usam estes aliases em vez de DTOs escritos à mão:
 * se uma rota, um campo, um enum ou a nulabilidade mudarem no backend, `npm run
 * api:generate` atualiza `generated.ts` e o `npm run typecheck` aponta o que quebrou.
 */
export type Schemas = components['schemas']

type JsonContent<T> = T extends { content: { 'application/json': infer Body } } ? Body : never

/** Corpo JSON de `METHOD path`. Falha na compilação se a rota ou o método deixarem de existir. */
export type RequestBody<P extends keyof paths, M extends keyof paths[P]> =
  paths[P][M] extends { requestBody?: infer Request } ? JsonContent<NonNullable<Request>> : never

/** Corpo JSON da resposta `S` de `METHOD path`. */
export type ResponseBody<P extends keyof paths, M extends keyof paths[P], S extends number = 200> =
  paths[P][M] extends { responses: infer Responses } ? (S extends keyof Responses ? JsonContent<Responses[S]> : never) : never

// Auth
export type ApiLoginRequest = RequestBody<'/auth/login', 'post'>
export type ApiTokenResponse = ResponseBody<'/auth/login', 'post'>
export type ApiRefreshRequest = RequestBody<'/auth/refresh', 'post'>
export type ApiAccessTokenResponse = ResponseBody<'/auth/refresh', 'post'>
export type ApiLogoutRequest = RequestBody<'/auth/logout', 'post'>
export type ApiMe = ResponseBody<'/auth/me', 'get'>
/** Corpo de erro: `{ detail: string }` (ErrorResponse) ou a lista `{ loc, msg, type }` do 422 do FastAPI. */
export type ApiErrorBody = Partial<Schemas['ErrorResponse']> | Partial<Schemas['HTTPValidationError']>

// Categorias
export type ApiCategory = ResponseBody<'/categories', 'get'>[number]

// Viagens
export type ApiTripStatus = Schemas['TripStatus']
export type ApiTrip = ResponseBody<'/trips', 'post', 201>
export type ApiTripCreate = RequestBody<'/trips', 'post'>
export type ApiTripList = ResponseBody<'/trips', 'get'>
export type ApiTripDetail = ResponseBody<'/trips/{trip_id}', 'get'>
export type ApiTripCloseRequest = RequestBody<'/trips/{trip_id}/close', 'patch'>
export type ApiTripClosed = ResponseBody<'/trips/{trip_id}/close', 'patch'>
export type ApiTripReopened = ResponseBody<'/trips/{trip_id}/reopen', 'post'>
export type ApiCategoryTotal = ApiTripDetail['totals_by_category'][number]

// Despesas
export type ApiExpense = ResponseBody<'/trips/{trip_id}/expenses', 'post', 201>
export type ApiExpenseCreate = RequestBody<'/trips/{trip_id}/expenses', 'post'>
export type ApiExpenseUpdate = RequestBody<'/expenses/{expense_id}', 'patch'>
export type ApiExpenseUpdated = ResponseBody<'/expenses/{expense_id}', 'patch'>

// Notas fiscais: upload por URL pré-assinada e leitura
export type ApiReceiptUploadRequest = RequestBody<'/uploads/receipts', 'post'>
export type ApiReceiptUploadTicket = ResponseBody<'/uploads/receipts', 'post', 201>
export type ApiReceiptReadRequest = RequestBody<'/uploads/receipts/read', 'post'>
export type ApiReceiptReadTicket = ResponseBody<'/uploads/receipts/read', 'post'>
export type ApiReceiptConfirmRequest = RequestBody<'/uploads/receipts/confirm', 'post'>
export type ApiReceiptConfirmResponse = ResponseBody<'/uploads/receipts/confirm', 'post'>

// OCR
export type ApiOcrStatus = Schemas['ReceiptOcrStatus']
export type ApiExpenseOcr = ResponseBody<'/expenses/{expense_id}/ocr', 'get'>
export type ApiOcrExtraction = NonNullable<ApiExpenseOcr['extraction']>
export type ApiOcrCorrection = RequestBody<'/expenses/{expense_id}/ocr', 'patch'>
export type ApiOcrCorrected = ResponseBody<'/expenses/{expense_id}/ocr', 'patch'>

// Notificações
export type ApiNotificationList = ResponseBody<'/notifications', 'get'>
export type ApiNotification = ApiNotificationList['items'][number]
export type ApiMarkAllRead = ResponseBody<'/notifications/read-all', 'post'>

/** Torna um enum do backend exaustivo: `Record<Valor, true>` exige uma chave para cada valor publicado. */
export function enumValues<T extends string>(flags: Record<T, true>): readonly T[] {
  return Object.keys(flags) as T[]
}

// Cada alias acima precisa resolver para um tipo real; `never` indica rota/status que sumiu do contrato.
type Resolved<T> = [T] extends [never] ? false : true
type Assert<T extends true> = T
export type ContractGuards = [
  Assert<Resolved<ApiLoginRequest>>, Assert<Resolved<ApiTokenResponse>>, Assert<Resolved<ApiRefreshRequest>>,
  Assert<Resolved<ApiAccessTokenResponse>>, Assert<Resolved<ApiLogoutRequest>>, Assert<Resolved<ApiMe>>,
  Assert<Resolved<ApiCategory>>, Assert<Resolved<ApiTrip>>, Assert<Resolved<ApiTripCreate>>,
  Assert<Resolved<ApiTripList>>, Assert<Resolved<ApiTripDetail>>, Assert<Resolved<ApiTripCloseRequest>>,
  Assert<Resolved<ApiTripClosed>>, Assert<Resolved<ApiTripReopened>>, Assert<Resolved<ApiExpense>>,
  Assert<Resolved<ApiExpenseCreate>>, Assert<Resolved<ApiExpenseUpdate>>, Assert<Resolved<ApiExpenseUpdated>>,
  Assert<Resolved<ApiReceiptUploadRequest>>, Assert<Resolved<ApiReceiptUploadTicket>>,
  Assert<Resolved<ApiReceiptReadRequest>>, Assert<Resolved<ApiReceiptReadTicket>>,
  Assert<Resolved<ApiReceiptConfirmRequest>>, Assert<Resolved<ApiReceiptConfirmResponse>>, Assert<Resolved<ApiExpenseOcr>>,
  Assert<Resolved<ApiOcrCorrection>>, Assert<Resolved<ApiOcrCorrected>>, Assert<Resolved<ApiNotificationList>>,
  Assert<Resolved<ApiMarkAllRead>>,
]
