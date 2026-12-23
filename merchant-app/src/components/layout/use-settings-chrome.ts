import { SETTINGS_MOTION, isMotionTestEnv, useMotionEnabled } from '@afterlead/ui'
import { useEffect, useRef, useState } from 'react'

import { canonicalizeLocation } from '@/lib/nav-config'
import { isSettingsPath } from '@/lib/settings-return'

/** Time for the whole nav stagger to finish; the last items start a few steps late. */
export const SETTINGS_NAV_ENTER_MS = SETTINGS_MOTION.enterMs + SETTINGS_MOTION.staggerMs * 20

export type SettingsChromePhase = 'app' | 'enter-labels' | 'settings' | 'leave-items' | 'leave-rail'

/**
 * Settings enter: labels fade 150 ms, then rail 250 ms.
 * Settings leave: items exit 150 ms, then rail expands.
 */
export function useSettingsChrome(pathname: string) {
  const want = isSettingsPath(pathname)
  const motion = useMotionEnabled() && !isMotionTestEnv()
  const [phase, setPhase] = useState<SettingsChromePhase>(want ? 'settings' : 'app')
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  useEffect(() => {
    const current = phaseRef.current
    if (want) {
      if (current === 'settings' || current === 'enter-labels') return
      if (!motion) {
        setPhase('settings')
        return
      }
      setPhase('enter-labels')
      const id = window.setTimeout(() => setPhase('settings'), SETTINGS_MOTION.labelsFadeMs)
      return () => window.clearTimeout(id)
    }
    if (current === 'app' || current === 'leave-rail') return
    if (!motion) {
      setPhase('app')
      return
    }
    setPhase('leave-items')
    let railTimer = 0
    const leave = window.setTimeout(() => {
      setPhase('leave-rail')
      railTimer = window.setTimeout(() => setPhase('app'), SETTINGS_MOTION.railMs)
    }, SETTINGS_MOTION.leaveMs)
    return () => {
      window.clearTimeout(leave)
      window.clearTimeout(railTimer)
    }
  }, [want, motion])

  // The nav entrance belongs to « outside → settings » (or a first load on a settings URL) only.
  // `settingsPath` remembers whether we were already in settings; it lives as long as the shell.
  const path = want ? canonicalizeLocation(pathname).pathname : null
  const [settingsPath, setSettingsPath] = useState(path)
  const [navEnter, setNavEnter] = useState(want)
  if (settingsPath !== path) {
    setSettingsPath(path)
    if (path === null) setNavEnter(false)
    else if (settingsPath === null) setNavEnter(true)
    // A hub redirecting to its first tab (…/confirmation → …/horaires) is still the same entrance.
    else if (!path.startsWith(`${settingsPath}/`)) setNavEnter(false)
  }
  useEffect(() => {
    if (!navEnter || phase !== 'settings') return
    const id = window.setTimeout(() => setNavEnter(false), SETTINGS_NAV_ENTER_MS)
    return () => window.clearTimeout(id)
  }, [navEnter, phase])

  const inSettings = phase === 'enter-labels' || phase === 'settings' || phase === 'leave-items'
  const labelsCollapsed = phase !== 'app' && phase !== 'leave-rail'
  const railCollapsed = phase === 'settings' || phase === 'leave-items'
  const showSettingsNav = phase === 'settings' || phase === 'leave-items'
  const leaving = phase === 'leave-items'

  return {
    phase,
    inSettings,
    labelsCollapsed,
    railCollapsed,
    showSettingsNav,
    leaving,
    navEnter,
    settingsRail: railCollapsed,
  }
}
