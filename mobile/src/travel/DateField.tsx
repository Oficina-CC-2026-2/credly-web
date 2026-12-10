import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { theme } from '../theme'
import { shortDate } from './format'
import { validIsoDate } from './expense-validation'

type Props = {
  label: string
  value: string
  onChange(value: string): void
  disabled?: boolean
  maximumDate?: string
}

function nativeDate(value: string) {
  if (!validIsoDate(value)) return new Date()
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year!, month! - 1, day!, 12)
}

function isoDate(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

export function DateField({ label, value, onChange, disabled = false, maximumDate }: Props) {
  const [visible, setVisible] = useState(false)

  function select(event: DateTimePickerEvent, selected?: Date) {
    if (Platform.OS === 'android') setVisible(false)
    if (event.type === 'set' && selected) onChange(isoDate(selected))
  }

  return (
    <View style={dateStyles.container}>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={() => setVisible(true)}
        style={({ pressed }) => [dateStyles.control, pressed && dateStyles.pressed, disabled && dateStyles.disabled]}
      >
        <Text style={dateStyles.value}>{validIsoDate(value) ? shortDate(value) : 'Selecionar data'}</Text>
      </Pressable>
      {visible ? (
        <View style={dateStyles.picker}>
          <DateTimePicker
            value={nativeDate(value)}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            maximumDate={maximumDate ? nativeDate(maximumDate) : undefined}
            onChange={select}
          />
          {Platform.OS === 'ios' ? (
            <Pressable accessibilityRole="button" onPress={() => setVisible(false)} style={dateStyles.done}>
              <Text style={dateStyles.doneText}>Concluir</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

const dateStyles = StyleSheet.create({
  container: { gap: 8 },
  control: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, backgroundColor: '#fff' },
  value: { color: theme.colors.ink, fontSize: 15 },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.5 },
  picker: { gap: 8 },
  done: { alignSelf: 'flex-end', padding: 10 },
  doneText: { color: theme.colors.primary, fontWeight: '700' },
})
