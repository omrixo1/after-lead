import { useLayoutEffect, type RefObject } from 'react'

const STORAGE_PREFIX = 'al-scroll:'
const MAX_RESTORE_FRAMES = 60

function read(key: string): number {
  try {
    return Number(sessionStorage.getItem(STORAGE_PREFIX + key) ?? 0) || 0
  } catch {
    return 0
  }
}

function write(key: string, value: number) {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + key, String(Math.round(value)))
  } catch {
    /* stockage indisponible (navigation privée) */
  }
}

/**
 * Restaure le défilement du conteneur de contenu au retour arrière (POP) ;
 * remonte en haut sur une nouvelle navigation (PUSH) ; ne touche à rien sinon (REPLACE).
 * Le contenu pouvant se charger après coup, la restauration réessaie ~1 s
 * et s’arrête dès que l’utilisateur fait défiler lui-même.
 */
export function useScrollRestoration(
  ref: RefObject<HTMLElement | null>,
  pathKey: string,
  navigation: 'POP' | 'PUSH' | 'REPLACE',
) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return

    let raf = 0
    let frames = 0
    let restoring = navigation === 'POP'
    const target = restoring ? read(pathKey) : 0
    const stopRestoring = () => {
      restoring = false
      cancelAnimationFrame(raf)
    }

    // From a frame (still before paint): writing scrollTop inside the commit forces a full layout.
    const reset = navigation === 'PUSH' ? requestAnimationFrame(() => (el.scrollTop = 0)) : 0
    if (restoring && target > 0) {
      const apply = () => {
        if (!restoring) return
        el.scrollTop = target
        if (Math.abs(el.scrollTop - target) > 1 && frames++ < MAX_RESTORE_FRAMES) {
          raf = requestAnimationFrame(apply)
        } else {
          restoring = false
        }
      }
      apply()
    } else {
      restoring = false
    }

    let saveRaf = 0
    const onScroll = () => {
      if (restoring) return
      cancelAnimationFrame(saveRaf)
      saveRaf = requestAnimationFrame(() => write(pathKey, el.scrollTop))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('wheel', stopRestoring, { passive: true })
    el.addEventListener('touchstart', stopRestoring, { passive: true })
    return () => {
      cancelAnimationFrame(reset)
      stopRestoring()
      cancelAnimationFrame(saveRaf)
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('wheel', stopRestoring)
      el.removeEventListener('touchstart', stopRestoring)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey])
}
