import { useEffect, useRef, useState } from 'react'

import { addressPatch, savableAddressPatch, type AddressValue } from './address-model'

/** Quiet time after the last change before the address saves itself. */
export const ADDRESS_AUTOSAVE_MS = 600
const SAVED_HINT_MS = 2000

/**
 * Draft of an address that saves itself 600 ms after the last change (`saveNow` at once). Only the part the server
 * accepts is sent (a délégation not of the list / a code postal not of 4 digits stay in the draft). Once the saved
 * address changes, a draft without newer edits follows it. Every draft is reported to `onDraftChange`.
 */
export function useAddressAutoSave({
  value,
  onSave,
  onDraftChange,
  enabled = true,
}: {
  value: AddressValue
  onSave?: (patch: Partial<AddressValue>) => Promise<unknown> | void
  onDraftChange?: (draft: AddressValue) => void
  enabled?: boolean
}) {
  const [draft, setDraft] = useState<AddressValue>(value)
  const [saving, setSaving] = useState(false)
  const [savedHint, setSavedHint] = useState(false)
  const [followed, setFollowed] = useState(value)
  /** Draft last handed to `onSave`. */
  const [sent, setSent] = useState<AddressValue | null>(null)
  if (Object.keys(addressPatch(followed, value)).length > 0) {
    setFollowed(value)
    const untouched = draft === sent || Object.keys(addressPatch(followed, draft)).length === 0
    if (untouched && Object.keys(addressPatch(draft, value)).length > 0) setDraft(value)
  }

  const latest = useRef({ value, draft, onSave, onDraftChange })
  useEffect(() => {
    latest.current = { value, draft, onSave, onDraftChange }
  })
  const timerRef = useRef<number | null>(null)
  const hintTimerRef = useRef<number | null>(null)
  const firstDraftRef = useRef(true)

  useEffect(() => {
    latest.current.onDraftChange?.(draft)
  }, [draft])

  async function saveNow() {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = null
    const { value: saved, draft: d, onSave: persist } = latest.current
    const { patch } = savableAddressPatch(saved, d)
    if (Object.keys(patch).length === 0 || !persist) return
    setSent(d)
    setSaving(true)
    try {
      await persist(patch)
      setSavedHint(true)
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current)
      hintTimerRef.current = window.setTimeout(() => setSavedHint(false), SAVED_HINT_MS)
    } catch {
      // The caller shows the error; the draft stays as typed and still counts for the page.
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!enabled) return
    if (firstDraftRef.current) {
      firstDraftRef.current = false
      return
    }
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void saveNow(), ADDRESS_AUTOSAVE_MS)
  }, [draft, enabled])

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current)
    },
    [],
  )

  return { draft, setDraft, saving, savedHint, saveNow }
}
