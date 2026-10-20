import * as SecureStore from 'expo-secure-store'
import { HttpMobileAuthService } from './auth-service'
import { MobileApiClient } from './api-client'
import { SecureTokenStore } from './secure-token-store'
import { ApiUnavailableError, InvalidCredentialsError } from './errors'
beforeEach(() => {
  jest.resetAllMocks()
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => key.includes('refresh') ? 'refresh' : 'access')
  jest.mocked(SecureStore.deleteItemAsync).mockResolvedValue()
  jest.mocked(SecureStore.setItemAsync).mockResolvedValue()
})
function service(request: jest.Mock) {
  const storage = new SecureTokenStore()
  return { storage, service: new HttpMobileAuthService({ request } as unknown as MobileApiClient, storage) }
}
it('preserva tokens e informa falha de rede ao restaurar', async () => {
  const subject = service(jest.fn().mockRejectedValue(new ApiUnavailableError()))
  await expect(subject.service.restoreSession()).rejects.toBeInstanceOf(ApiUnavailableError)
  expect(await subject.storage.hasSession()).toBe(true)
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled()
})
it('remove sessão definitivamente expirada', async () => {
  const subject = service(jest.fn().mockRejectedValue(new InvalidCredentialsError()))
  await expect(subject.service.restoreSession()).resolves.toBeNull()
  expect(await subject.storage.hasSession()).toBe(false)
  expect(SecureStore.deleteItemAsync).toHaveBeenCalledTimes(2)
})
it('não persiste senha e encerra localmente mesmo se logout HTTP falhar', async () => {
  const request = jest.fn().mockResolvedValueOnce({ access_token: 'access', refresh_token: 'refresh' }).mockResolvedValueOnce({ id: '1', name: 'A', email: 'a@test.com', role: 'colaborador', tenant_id: 'tenant', tenant_name: 'A' }).mockRejectedValueOnce(new ApiUnavailableError())
  const subject = service(request)
  await subject.service.login({ email: 'A@test.com', password: 'secret', rememberMe: true })
  expect(jest.mocked(SecureStore.setItemAsync).mock.calls.map((call) => call[1])).toEqual(['access', 'refresh'])
  await subject.service.logout()
  expect(await subject.storage.hasSession()).toBe(false)
})
