import type * as Errors from '../auth/errors'

/**
 * Segunda avaliação do módulo `auth/errors`, como acontece num bundle web em que o mesmo arquivo
 * chega por dois caminhos (Metro com symlinks, runner improvisado): as classes são outras, então
 * `erroDaCopia instanceof ClasseDoApp` devolve `false` mesmo sendo "o mesmo" erro. O app decide
 * pelo `code`, e estes testes usam esta cópia para garantir que continua decidindo certo.
 */
export function loadForeignErrors(): typeof Errors {
  let copy: typeof Errors | undefined
  jest.isolateModules(() => {
    copy = jest.requireActual<typeof Errors>('../auth/errors')
  })
  if (!copy) throw new Error('Não foi possível carregar a segunda cópia de auth/errors.')
  return copy
}
