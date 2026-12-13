/* i18n-ignore-file — dev-only console diagnostics, not user-facing UI. */
import { useEffect } from 'react'

const LOG_PREFIX = '[button-press]'

function isVisible(el: HTMLElement): boolean {
  if (el.getAttribute('aria-hidden') === 'true') return false
  if (el.closest('[aria-hidden="true"], [hidden], [data-motion-pop-id]')) return false
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function hasPressTransition(el: HTMLElement): boolean {
  if (el.classList.contains('motion-press')) return true
  if (el.dataset.alInteractive != null || el.dataset.noPress != null) return true
  const style = window.getComputedStyle(el)
  const t = `${style.transitionProperty} ${style.transitionDuration}`
  // Accept any non-zero transition (hover colour or transform).
  if (/0s|0ms/.test(style.transitionDuration) && !/,/.test(style.transitionDuration)) {
    // All durations zero → no transition
    const durations = style.transitionDuration.split(',').map((s) => s.trim())
    if (durations.every((d) => d === '0s' || d === '0ms')) return false
  }
  return (
    style.transitionProperty !== 'none' &&
    style.transitionDuration !== '0s' &&
    t.length > 0
  )
}

/**
 * Dev-only: after paint, warn about visible buttons / role=button without a
 * hover/press transition (motion-press or any CSS transition).
 */
export function useButtonPressDevCheck(enabled = import.meta.env.DEV) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return

    let timer = 0
    let lastKey = ''
    const run = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const nodes = Array.from(
          document.querySelectorAll<HTMLElement>('button, [role="button"]'),
        ).filter((el) => isVisible(el) && !hasPressTransition(el))
        const key = nodes
          .map((el) => `${el.tagName}|${el.getAttribute('aria-label') ?? ''}|${el.className}`)
          .join(';')
        if (key === lastKey) return
        lastKey = key
        if (nodes.length === 0) {
          console.info(`${LOG_PREFIX} ok — 0 visible buttons without transition`)
          return
        }
        console.warn(
          `${LOG_PREFIX} ${nodes.length} visible button(s) without hover/press transition:`,
          nodes.map((el) => ({
            tag: el.tagName.toLowerCase(),
            ariaLabel: el.getAttribute('aria-label'),
            className: el.className,
            text: (el.textContent ?? '').trim().slice(0, 40),
          })),
        )
      }, 600)
    }

    run()
    const mo = new MutationObserver(run)
    mo.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', run)
    return () => {
      window.clearTimeout(timer)
      mo.disconnect()
      window.removeEventListener('resize', run)
    }
  }, [enabled])
}
