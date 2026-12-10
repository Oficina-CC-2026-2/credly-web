import { formatInstant } from '../../lib/datetime'

// Data e hora de um timestamp ISO da API, no fuso de Brasília; devolve o texto original se não
// for uma data válida.
export const formatDateTime = formatInstant
