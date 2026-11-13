import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { View } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'

import { envCheck } from '../src/config/env'
import { I18nProvider, useI18n } from '../src/i18n'
import { colors } from '../src/theme'
import { EnvBadge } from '../src/ui/EnvBadge'
import { EnvBlocked } from '../src/ui/EnvBlocked'

function Shell() {
  const { rtl, t } = useI18n()
  return (
    <View style={{ flex: 1, direction: rtl ? 'rtl' : 'ltr', backgroundColor: colors.surface0 }}>
      <StatusBar style="light" />
      <EnvBadge />
      {envCheck.ok ? (
        <Stack screenOptions={{ headerTitleAlign: 'center' }}>
          <Stack.Screen name="index" options={{ title: t('app.title') }} />
          <Stack.Screen name="scanner-lab" options={{ title: t('scanner.title') }} />
        </Stack>
      ) : (
        <EnvBlocked problem={envCheck.problem} />
      )}
    </View>
  )
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <Shell />
      </I18nProvider>
    </SafeAreaProvider>
  )
}
