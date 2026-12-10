import { loadForeignErrors } from '../test/foreign-errors'
import {
  ApiError, ApiUnavailableError, classifyExpenseError, DuplicateReceiptError, ERROR_CODE, FutureExpenseDateError,
  InvalidCredentialsError, InvalidReceiptError, InvalidSessionError, isApiError, isApiUnavailableError,
  isDuplicateReceiptError, isFutureExpenseDateError, isInvalidCredentialsError, isInvalidReceiptError,
  isInvalidSessionError, isRefreshRejection, isSessionExpiredError, isTransientError, SessionExpiredError,
} from './errors'

// Regressão do achado A3 (fila offline não captura a queda da API no Expo web): o app decidia por
// `instanceof` entre módulos e, com a classe avaliada duas vezes, o ramo de enfileirar nunca rodava.
describe('erros do app: decisão pelo código, não pela identidade da classe', () => {
  const foreign = loadForeignErrors()

  it('premissa: a cópia carregada em separado de fato quebra o instanceof', () => {
    expect(new foreign.ApiUnavailableError()).not.toBeInstanceOf(ApiUnavailableError)
    expect(new foreign.ApiError('x', 500)).not.toBeInstanceOf(ApiError)
    expect(new foreign.DuplicateReceiptError()).not.toBeInstanceOf(ApiError)
  })

  it('cada erro leva um código próprio, e os códigos não se repetem', () => {
    expect(new InvalidCredentialsError().code).toBe(ERROR_CODE.invalidCredentials)
    expect(new SessionExpiredError().code).toBe(ERROR_CODE.sessionExpired)
    expect(new ApiUnavailableError().code).toBe(ERROR_CODE.apiUnavailable)
    expect(new ApiError('x', 500).code).toBe(ERROR_CODE.api)
    expect(new InvalidReceiptError().code).toBe(ERROR_CODE.invalidReceipt)
    expect(new DuplicateReceiptError().code).toBe(ERROR_CODE.duplicateReceipt)
    expect(new FutureExpenseDateError().code).toBe(ERROR_CODE.futureExpenseDate)
    expect(new InvalidSessionError('x').code).toBe(ERROR_CODE.invalidSession)
    const codes = Object.values(ERROR_CODE)
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('os preditos reconhecem o erro da outra cópia do módulo', () => {
    expect(isApiUnavailableError(new foreign.ApiUnavailableError())).toBe(true)
    expect(isInvalidCredentialsError(new foreign.InvalidCredentialsError())).toBe(true)
    expect(isSessionExpiredError(new foreign.SessionExpiredError())).toBe(true)
    expect(isInvalidReceiptError(new foreign.InvalidReceiptError('x'))).toBe(true)
    expect(isDuplicateReceiptError(new foreign.DuplicateReceiptError())).toBe(true)
    expect(isFutureExpenseDateError(new foreign.FutureExpenseDateError())).toBe(true)
    expect(isInvalidSessionError(new foreign.InvalidSessionError('x'))).toBe(true)
  })

  it('isApiError cobre ApiError e todas as subclasses, de qualquer cópia', () => {
    const family = [
      new ApiError('x', 500), new InvalidReceiptError(), new DuplicateReceiptError(),
      new FutureExpenseDateError(), new InvalidSessionError('x'),
      new foreign.ApiError('x', 500), new foreign.InvalidReceiptError(), new foreign.DuplicateReceiptError(),
      new foreign.FutureExpenseDateError(), new foreign.InvalidSessionError('x'),
    ]
    expect(family.map((error) => isApiError(error))).toEqual(family.map(() => true))
    expect(isApiError(new ApiUnavailableError())).toBe(false)
    expect(isApiError(new InvalidCredentialsError())).toBe(false)
    expect(isApiError(new foreign.SessionExpiredError())).toBe(false)
  })

  it('um preditado não aceita o erro do vizinho', () => {
    expect(isApiUnavailableError(new foreign.ApiError('x', 503))).toBe(false)
    expect(isDuplicateReceiptError(new foreign.InvalidReceiptError())).toBe(false)
    expect(isInvalidReceiptError(new foreign.DuplicateReceiptError())).toBe(false)
    expect(isFutureExpenseDateError(new foreign.ApiError('x', 422))).toBe(false)
  })

  it('não se deixa enganar por valores que não são erros do app', () => {
    const impostors: unknown[] = [
      undefined, null, 'credly.api-unavailable', 42, {},
      new Error('Network request failed'),
      Object.assign(new Error('reset'), { code: 'ECONNRESET' }),
      // Código do app sem `status` numérico: não é uma resposta HTTP recusada.
      { code: ERROR_CODE.api, message: 'x' },
      { code: ERROR_CODE.api, status: '500' },
    ]
    for (const value of impostors) {
      expect(isApiUnavailableError(value)).toBe(false)
      expect(isApiError(value)).toBe(false)
      expect(isTransientError(value)).toBe(false)
      expect(isRefreshRejection(value)).toBe(false)
    }
  })

  describe('isTransientError e isRefreshRejection com erros da outra cópia', () => {
    it('rede, timeout, 5xx e 429 são transitórios', () => {
      expect(isTransientError(new foreign.ApiUnavailableError())).toBe(true)
      expect(isTransientError(new foreign.ApiError('x', 500))).toBe(true)
      expect(isTransientError(new foreign.ApiError('x', 503))).toBe(true)
      expect(isTransientError(new foreign.ApiError('x', 429))).toBe(true)
    })

    it('4xx definitivo, sessão inválida e credenciais não são transitórios', () => {
      expect(isTransientError(new foreign.ApiError('x', 409))).toBe(false)
      expect(isTransientError(new foreign.ApiError('x', 422))).toBe(false)
      expect(isTransientError(new foreign.InvalidSessionError('x'))).toBe(false)
      expect(isTransientError(new foreign.InvalidCredentialsError())).toBe(false)
    })

    it('só 400, 401 e 403 do refresh derrubam a sessão', () => {
      expect(isRefreshRejection(new foreign.InvalidCredentialsError())).toBe(true)
      expect(isRefreshRejection(new foreign.ApiError('x', 400))).toBe(true)
      expect(isRefreshRejection(new foreign.ApiError('x', 403))).toBe(true)
      expect(isRefreshRejection(new foreign.ApiError('x', 500))).toBe(false)
      expect(isRefreshRejection(new foreign.ApiUnavailableError())).toBe(false)
    })
  })

  describe('classifyExpenseError', () => {
    it('reconhece nota duplicada e data futura mesmo num ApiError da outra cópia', () => {
      const duplicate = classifyExpenseError(new foreign.ApiError('Comprovante duplicado', 409))
      expect(duplicate).toBeInstanceOf(DuplicateReceiptError)
      expect(isDuplicateReceiptError(duplicate)).toBe(true)

      const future = classifyExpenseError(
        new foreign.ApiError('Data da despesa não pode estar no futuro', 422),
      )
      expect(future).toBeInstanceOf(FutureExpenseDateError)
    })

    it('deixa passar intacto o que não é ApiError simples, inclusive subclasses da outra cópia', () => {
      const typed = new foreign.InvalidReceiptError('x')
      expect(classifyExpenseError(typed)).toBe(typed)
      const already = new foreign.DuplicateReceiptError()
      expect(classifyExpenseError(already)).toBe(already)
      const network = new foreign.ApiUnavailableError()
      expect(classifyExpenseError(network)).toBe(network)
      const other = new foreign.ApiError('A viagem já foi encerrada.', 409)
      expect(classifyExpenseError(other)).toBe(other)
    })
  })
})
