import { StyleSheet, Text, View } from 'react-native'

import type { EnvProblem } from '../config/env-guard'
import { useI18n } from '../i18n'
import { colors, font, radius, space } from '../theme'

export function EnvBlocked({ problem }: { problem: EnvProblem }) {
  const { t } = useI18n()
  return (
    <View style={styles.wrap} testID="env-blocked">
      <View style={styles.card}>
        <Text style={styles.title}>{t('env.blocked.title')}</Text>
        <Text style={styles.problem}>{t(`env.problem.${problem}`)}</Text>
        <Text style={styles.body}>{t('env.blocked.body')}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: colors.dangerSoft },
  card: { backgroundColor: colors.surface2, borderRadius: radius.card, padding: space.xl, gap: space.md },
  title: { ...font.title, color: colors.danger },
  problem: { ...font.section, color: colors.text },
  body: { ...font.body, color: colors.textSecondary },
})
