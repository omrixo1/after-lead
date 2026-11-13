import { CameraView, useCameraPermissions } from 'expo-camera'
import { useCallback, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

import { DATAWEDGE_PROFILE, OPS_SCAN_ACTION, OpsScanner } from '../modules/ops-scanner'
import { useI18n, type MessageKey } from '../src/i18n'
import type { ScanEvent } from '../src/scanner/pipeline'
import { ScanWedgeInput } from '../src/scanner/ScanWedgeInput'
import { useScanner } from '../src/scanner/useScanner'
import { colors, font, radius, space, touch } from '../src/theme'

const MAX_ROWS = 30

const CAMERA_TYPES = ['qr', 'datamatrix', 'code128', 'ean13', 'ean8', 'upc_a', 'upc_e', 'code39', 'itf14', 'pdf417'] as const

export default function ScannerLab() {
  const { t } = useI18n()
  const [scans, setScans] = useState<ScanEvent[]>([])
  const [manual, setManual] = useState('')
  const [manualFocused, setManualFocused] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [permission, requestPermission] = useCameraPermissions()

  const onScan = useCallback((e: ScanEvent) => setScans((prev) => [e, ...prev].slice(0, MAX_ROWS)), [])
  const { push, nativeAvailable, device, duplicates } = useScanner({ onScan })

  const submitManual = () => {
    push({ data: manual, source: 'manual' })
    setManual('')
  }

  return (
    <View style={styles.wrap}>
      <ScanWedgeInput active={!manualFocused} onCode={(code) => push({ data: code, source: 'wedge' })} />

      <View style={styles.card}>
        <Text style={styles.section}>{t('scanner.hardware')}</Text>
        <Text style={styles.meta}>
          {nativeAvailable && device
            ? t('scanner.native.available', { device: `${device.manufacturer} ${device.model}` })
            : t('scanner.native.missing')}
        </Text>
        {nativeAvailable ? (
          <View style={styles.row}>
            <Button
              label={t('scanner.configureDataWedge')}
              onPress={() => {
                OpsScanner?.configureDataWedge(DATAWEDGE_PROFILE, OPS_SCAN_ACTION)
                setConfigured(true)
              }}
            />
            <Button
              label={t('scanner.claimHoneywell')}
              onPress={() => {
                OpsScanner?.claimHoneywell(OPS_SCAN_ACTION)
                setConfigured(true)
              }}
            />
          </View>
        ) : null}
        {configured ? <Text style={styles.ok}>{t('scanner.configured')}</Text> : null}
        <Text style={styles.meta}>{t('scanner.wedge.hint')}</Text>
      </View>

      <View style={styles.row}>
        <TextInput
          value={manual}
          onChangeText={setManual}
          onFocus={() => setManualFocused(true)}
          onBlur={() => setManualFocused(false)}
          onSubmitEditing={submitManual}
          placeholder={t('scanner.manual.placeholder')}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
          testID="manual-input"
        />
        <Button label={t('scanner.manual.submit')} onPress={submitManual} />
      </View>

      <Button
        label={t(cameraOn ? 'scanner.camera.close' : 'scanner.camera.open')}
        onPress={async () => {
          if (!cameraOn && !permission?.granted) {
            const res = await requestPermission()
            if (!res.granted) return
          }
          setCameraOn((v) => !v)
        }}
      />
      {permission && !permission.granted && !permission.canAskAgain ? (
        <Text style={styles.error}>{t('scanner.camera.denied')}</Text>
      ) : null}
      {cameraOn && permission?.granted ? (
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: [...CAMERA_TYPES] }}
          onBarcodeScanned={({ type, data }) => push({ data, source: 'camera', labelType: type })}
        />
      ) : null}

      <View style={styles.listHeader}>
        <Text style={styles.meta}>{t('scanner.count', { count: scans.length, dupes: duplicates })}</Text>
        <Pressable onPress={() => setScans([])} hitSlop={12}>
          <Text style={styles.link}>{t('scanner.clear')}</Text>
        </Pressable>
      </View>
      <FlatList
        data={scans}
        keyExtractor={(s) => String(s.seq)}
        ListEmptyComponent={<Text style={styles.meta}>{t('scanner.empty')}</Text>}
        renderItem={({ item }) => <ScanRow scan={item} />}
        contentContainerStyle={{ gap: space.sm, paddingBottom: space.xxl }}
      />
    </View>
  )
}

function ScanRow({ scan }: { scan: ScanEvent }) {
  const { t } = useI18n()
  const fields: Array<[MessageKey, string | null]> = [
    ['scanner.field.source', scan.source],
    ['scanner.field.symbology', scan.symbology],
    ['scanner.field.key', scan.key],
    ['scanner.field.batch', scan.batch],
    ['scanner.field.expiry', scan.expiry],
  ]
  return (
    <View style={styles.card} testID="scan-row">
      <Text style={styles.section}>{t(`scanner.kind.${scan.kind}`)}</Text>
      <Text style={styles.mono} numberOfLines={2}>
        {scan.value}
      </Text>
      {fields
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <Text key={k} style={styles.meta}>
            {t(k)}: {v}
          </Text>
        ))}
    </View>
  )
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: space.lg, gap: space.md },
  card: {
    backgroundColor: colors.surface2,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.xs,
  },
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', alignItems: 'center' },
  section: { ...font.section, color: colors.text },
  meta: { ...font.meta, color: colors.textSecondary },
  mono: { ...font.mono, color: colors.text },
  ok: { ...font.meta, color: colors.success },
  error: { ...font.meta, color: colors.danger },
  link: { ...font.body, color: colors.accent, fontWeight: '600' },
  input: {
    flex: 1,
    minHeight: touch.minHeight,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    paddingHorizontal: space.md,
    ...font.body,
  },
  button: {
    minHeight: touch.minHeight,
    paddingHorizontal: space.lg,
    borderRadius: radius.control,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { ...font.section, color: colors.accentText },
  camera: { height: 220, borderRadius: radius.card, overflow: 'hidden' },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
})
