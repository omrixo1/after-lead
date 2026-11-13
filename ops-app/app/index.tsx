import { Link } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useI18n } from '../src/i18n'
import { colors, font, radius, space, touch } from '../src/theme'
import { LocaleSwitcher } from '../src/ui/LocaleSwitcher'

export default function Home() {
  const { t } = useI18n()
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t('app.title')}</Text>
      <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
      <LocaleSwitcher />
      <Link href="/scanner-lab" asChild>
        <Pressable style={styles.primary} testID="open-scanner-lab">
          <Text style={styles.primaryText}>{t('home.openScannerLab')}</Text>
        </Pressable>
      </Link>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: space.xl, gap: space.lg },
  title: { ...font.title, color: colors.text },
  subtitle: { ...font.body, color: colors.textSecondary },
  primary: {
    minHeight: touch.minHeight,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { ...font.section, color: colors.accentText },
})
