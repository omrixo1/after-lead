import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useI18n } from '../i18n'
import { OPS_LOCALES } from '../i18n/messages'
import { colors, font, radius, space } from '../theme'

export function LocaleSwitcher() {
  const { locale, setLocale, t } = useI18n()
  return (
    <View style={styles.row} accessibilityLabel={t('lang.label')}>
      {OPS_LOCALES.map((l) => (
        <Pressable
          key={l}
          onPress={() => setLocale(l)}
          style={[styles.chip, l === locale && styles.active]}
          accessibilityState={{ selected: l === locale }}
        >
          <Text style={[styles.text, l === locale && styles.activeText]}>{l.toUpperCase()}</Text>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm },
  chip: {
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
  },
  active: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { ...font.body, color: colors.text, fontWeight: '600' },
  activeText: { color: colors.accentText },
})
