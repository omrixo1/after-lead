import { SETTINGS_MOTION, isMotionTestEnv, useMotionEnabled } from '@afterlead/ui'
import { useEffect, useRef, useState } from 'react'

import { isSettingsPath } from '@/lib/settings-return'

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
    settingsRail: railCollapsed,
  }
}
