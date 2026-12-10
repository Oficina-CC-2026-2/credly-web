import { fireEvent, screen } from '@testing-library/react-native'

/** Abre o seletor nativo do campo e confirma a data (AAAA-MM-DD), como o usuário faria. */
export function pickDate(label: string, iso: string) {
  fireEvent.press(screen.getByLabelText(label))
  const [year, month, day] = iso.split('-').map(Number)
  fireEvent(screen.getByTestId('datetimepicker'), 'onChange', { type: 'set' }, new Date(year!, month! - 1, day!, 12))
}
