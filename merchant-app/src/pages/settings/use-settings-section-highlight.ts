import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

import { SETTINGS_MOTION } from '@afterlead/ui'

/** After search Enter: scroll to `#id` and pulse the section for 1 s. */
export function useSettingsSectionHighlight() {
  const location = useLocation()
  useEffect(() => {
    const id = location.hash.replace(/^#/, '')
    if (!id) return
    let tries = 0
    let timer = 0
    let raf = 0
    const tick = () => {
      const el = document.getElementById(id)
      if (!el) {
        if (tries++ < 60) raf = window.requestAnimationFrame(tick)
        return
      }
      el.scrollIntoView({ block: 'center', inline: 'nearest' })
      el.classList.add('settings-section-highlight')
      timer = window.setTimeout(() => {
        el.classList.remove('settings-section-highlight')
      }, SETTINGS_MOTION.highlightMs)
    }
    raf = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      document.getElementById(id)?.classList.remove('settings-section-highlight')
    }
  }, [location.pathname, location.search, location.hash])
}
