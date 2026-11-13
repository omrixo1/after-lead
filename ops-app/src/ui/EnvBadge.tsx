import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { apiHost, appEnv } from '../config/env'
import { useI18n } from '../i18n'
import { colors, font, space } from '../theme'

/** Full-width banner on every screen of non-production builds. */
export function EnvBadge() {
  const { t } = useI18n()
  const insets = useSafeAreaInsets()
  if (!appEnv || appEnv === 'production') return null
  const bg = appEnv === 'review' ? colors.envReview : colors.envDevelopment
  return (
    <View style={[styles.wrap, { backgroundColor: bg, paddingTop: insets.top + space.sm }]} testID="env-badge">
      <Text style={styles.title}>{t(appEnv === 'review' ? 'env.badge.review' : 'env.badge.development')}</Text>
      <Text style={styles.host}>{t('env.apiHost', { host: apiHost })}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  title: { ...font.section, color: colors.accentText, fontSize: 18, fontWeight: '800', letterSpacing: 0.5 },
  host: { ...font.meta, color: colors.accentText, opacity: 0.9 },
})
