import { fireEvent, render, screen } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { DateField } from './DateField'
import { DateField as DateFieldWeb } from './DateField.web'

const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12)

describe('DateField (nativo)', () => {
  it('mostra a data no formato brasileiro e só abre o seletor ao tocar', () => {
    render(<DateField label="Data da despesa" value="2026-10-21" onChange={jest.fn()} />)

    expect(screen.getByText('21/10/2026')).toBeTruthy()
    expect(screen.queryByTestId('datetimepicker')).toBeNull()

    fireEvent.press(screen.getByLabelText('Data da despesa'))

    expect(screen.getByTestId('datetimepicker').props.value).toEqual(at(2026, 10, 21))
    expect(screen.getByTestId('datetimepicker').props.mode).toBe('date')
  })

  it('entrega a data escolhida como AAAA-MM-DD, sem deslocar o dia por fuso', () => {
    const onChange = jest.fn()
    render(<DateField label="Data da despesa" value="2026-10-21" onChange={onChange} />)
    fireEvent.press(screen.getByLabelText('Data da despesa'))

    fireEvent(screen.getByTestId('datetimepicker'), 'onChange', { type: 'set' }, at(2026, 1, 5))

    expect(onChange).toHaveBeenCalledWith('2026-01-05')
  })

  it('cancelar o seletor não muda a data', () => {
    const onChange = jest.fn()
    render(<DateField label="Data da despesa" value="2026-10-21" onChange={onChange} />)
    fireEvent.press(screen.getByLabelText('Data da despesa'))

    fireEvent(screen.getByTestId('datetimepicker'), 'onChange', { type: 'dismissed' }, undefined)

    expect(onChange).not.toHaveBeenCalled()
  })

  it('repassa a data máxima ao seletor', () => {
    render(<DateField label="Data da despesa" value="2026-10-21" maximumDate="2026-12-09" onChange={jest.fn()} />)
    fireEvent.press(screen.getByLabelText('Data da despesa'))

    expect(screen.getByTestId('datetimepicker').props.maximumDate).toEqual(at(2026, 12, 9))
  })

  it('sem data válida pede para selecionar e abre o seletor em hoje', () => {
    render(<DateField label="Data da despesa" value="" onChange={jest.fn()} />)

    expect(screen.getByText('Selecionar data')).toBeTruthy()
    fireEvent.press(screen.getByLabelText('Data da despesa'))
    expect(screen.getByTestId('datetimepicker').props.value).toBeInstanceOf(Date)
  })

  it('desabilitado não abre o seletor', () => {
    render(<DateField label="Data da despesa" value="2026-10-21" onChange={jest.fn()} disabled />)

    expect(screen.getByLabelText('Data da despesa').props.accessibilityState.disabled).toBe(true)
    fireEvent.press(screen.getByLabelText('Data da despesa'))
    expect(screen.queryByTestId('datetimepicker')).toBeNull()
  })

  it('no iOS o seletor fica aberto até tocar em Concluir', () => {
    const original = Platform.OS
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true })
    try {
      render(<DateField label="Data da despesa" value="2026-10-21" onChange={jest.fn()} />)
      fireEvent.press(screen.getByLabelText('Data da despesa'))
      expect(screen.getByTestId('datetimepicker').props.display).toBe('spinner')

      fireEvent.press(screen.getByRole('button', { name: 'Concluir' }))

      expect(screen.queryByTestId('datetimepicker')).toBeNull()
    } finally {
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true })
    }
  })

  it('no Android o seletor fecha ao escolher', () => {
    const original = Platform.OS
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true })
    try {
      render(<DateField label="Data da despesa" value="2026-10-21" onChange={jest.fn()} />)
      fireEvent.press(screen.getByLabelText('Data da despesa'))

      fireEvent(screen.getByTestId('datetimepicker'), 'onChange', { type: 'set' }, at(2026, 10, 22))

      expect(screen.queryByTestId('datetimepicker')).toBeNull()
    } finally {
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true })
    }
  })
})

describe('DateField (Expo web)', () => {
  it('usa o campo de data do navegador com a data máxima', () => {
    const { UNSAFE_getByType } = render(
      <DateFieldWeb label="Data da despesa" value="2026-10-21" maximumDate="2026-12-09" onChange={jest.fn()} />,
    )
    const input = UNSAFE_getByType('input' as never)

    expect(input.props).toMatchObject({ type: 'date', value: '2026-10-21', max: '2026-12-09', 'aria-label': 'Data da despesa' })
  })

  it('entrega a data digitada ou escolhida no calendário do navegador', () => {
    const onChange = jest.fn()
    const { UNSAFE_getByType } = render(<DateFieldWeb label="Data da despesa" value="2026-10-21" onChange={onChange} />)

    UNSAFE_getByType('input' as never).props.onChange({ currentTarget: { value: '2026-10-22' } })

    expect(onChange).toHaveBeenCalledWith('2026-10-22')
  })

  it('fica desabilitado quando pedido', () => {
    const { UNSAFE_getByType } = render(<DateFieldWeb label="Data da despesa" value="2026-10-21" onChange={jest.fn()} disabled />)

    expect(UNSAFE_getByType('input' as never).props.disabled).toBe(true)
  })
})
