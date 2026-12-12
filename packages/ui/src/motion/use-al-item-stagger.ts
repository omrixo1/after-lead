import * as React from 'react'

/** Sets `--al-item-stagger` on each `[data-al-item]` under the root (menu open order). */
export function useAlItemStagger<T extends HTMLElement>() {
  const ref = React.useRef<T | null>(null)
  React.useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const apply = () => {
      root.querySelectorAll<HTMLElement>('[data-al-item]').forEach((el, i) => {
        el.style.setProperty('--al-item-stagger', String(i))
      })
    }
    apply()
    const mo = new MutationObserver(apply)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
  return ref
}

/** Merge a stagger ref with Radix/content `ref`. */
export function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (value: T | null) => {
    for (const ref of refs) {
      if (!ref) continue
      if (typeof ref === 'function') ref(value)
      else (ref as React.MutableRefObject<T | null>).current = value
    }
  }
}