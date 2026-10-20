import { SafeAreaProvider } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { MobileAuthApp } from './src/MobileAuthApp'

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <MobileAuthApp />
    </SafeAreaProvider>
  )
}
