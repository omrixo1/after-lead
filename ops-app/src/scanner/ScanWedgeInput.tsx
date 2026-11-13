import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import { StyleSheet, TextInput } from 'react-native'

import { createWedgeBuffer, WEDGE_IDLE_MS } from './wedge'

/**
 * Invisible focused input that captures keyboard-wedge scanners (no soft keyboard).
 * Keeps focus while `active`; pass active=false while a visible text field is in use.
 */
export function ScanWedgeInput({ active, onCode }: { active: boolean; onCode: (code: string) => void }) {
  const ref = useRef<ComponentRef<typeof TextInput>>(null)
  const buffer = useMemo(() => createWedgeBuffer(), [])
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [text, setText] = useState('')

  useEffect(() => {
    if (active) ref.current?.focus()
    else ref.current?.blur()
  }, [active])

  useEffect(() => () => {
    if (idle.current) clearTimeout(idle.current)
  }, [])

  const emit = (code: string | null) => {
    setText('')
    if (code) onCode(code)
  }

  return (
    <TextInput
      ref={ref}
      testID="scan-wedge-input"
      value={text}
      autoFocus={active}
      showSoftInputOnFocus={false}
      autoCorrect={false}
      autoCapitalize="none"
      submitBehavior="submit"
      caretHidden
      style={styles.hidden}
      onBlur={() => {
        if (active) setTimeout(() => ref.current?.focus(), 50)
      }}
      onChangeText={(next) => {
        if (idle.current) clearTimeout(idle.current)
        const code = buffer.onText(next)
        if (code !== null || /[\r\n]/.test(next)) return emit(code)
        setText(next)
        idle.current = setTimeout(() => emit(buffer.onIdle()), WEDGE_IDLE_MS)
      }}
      onSubmitEditing={() => {
        if (idle.current) clearTimeout(idle.current)
        emit(buffer.onIdle())
      }}
    />
  )
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
})
