// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import {
  ACCENT_PRESETS,
  applyAppearance,
  cachedAppearance,
  contrastRatio,
  ensureAccentContrast,
  mergeAppearance,
  persistAppearanceCache,
  resolveTheme,
  sanitizeAppearance,
  TEXT_SIZE_PX,
} from './appearance'

describe('mergeAppearance (personnel > espace de travail > application)', () => {
  it('défauts application quand rien n’est défini', () => {
    const merged = mergeAppearance({}, {})
    expect(merged.theme).toBe('system')
    expect(merged.textSize).toBe('normal')
    expect(merged.accentColor).toBeNull()
  })

  it('l’espace de travail fournit les valeurs de départ', () => {
    const merged = mergeAppearance({ theme: 'dark', density: 'compact' }, {})
    expect(merged.theme).toBe('dark')
    expect(merged.density).toBe('compact')
  })

  it('le choix personnel prime sur l’espace de travail', () => {
    const merged = mergeAppearance(
      { theme: 'dark', density: 'compact', sidebarWidth: 'wide' },
      { theme: 'light' },
    )
    expect(merged.theme).toBe('light')
    expect(merged.density).toBe('compact')
    expect(merged.sidebarWidth).toBe('wide')
  })

  it('accent null explicite = retour à la marque malgré l’espace', () => {
    const merged = mergeAppearance({ accentColor: '#2563eb' }, { accentColor: null })
    expect(merged.accentColor).toBeNull()
  })

  it('valeurs invalides ignorées des deux côtés', () => {
    const merged = mergeAppearance({ theme: 'neon' }, { textSize: 'huge', density: 'spacious' })
    expect(merged.theme).toBe('system')
    expect(merged.textSize).toBe('normal')
    expect(merged.density).toBe('spacious')
  })
})

describe('sanitizeAppearance', () => {
  it('rejette hex invalide et clés inconnues', () => {
    expect(sanitizeAppearance({ accentColor: 'red', inconnu: 1 })).toEqual({})
    expect(sanitizeAppearance({ accentColor: '#ABC123' })).toEqual({
      accentColor: '#abc123',
    })
  })
})

describe('contraste WCAG', () => {
  it('noir/blanc = 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
  })

  it('tous les presets passent AA après ajustement éventuel', () => {
    for (const hex of ACCENT_PRESETS) {
      const check = ensureAccentContrast(hex)
      expect(check.ratio).toBeGreaterThanOrEqual(4.5)
      expect(check.hex).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('une couleur trop claire est assombrie et signalée', () => {
    const check = ensureAccentContrast('#ffe08a')
    expect(check.adjusted).toBe(true)
    expect(check.ratio).toBeGreaterThanOrEqual(4.5)
  })

  it('une couleur déjà conforme est inchangée', () => {
    const check = ensureAccentContrast('#1e40af')
    expect(check.adjusted).toBe(false)
    expect(check.hex).toBe('#1e40af')
  })
})

describe('resolveTheme', () => {
  it('système suit l’OS, choix explicite prioritaire', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})

describe('applyAppearance + cache (boot)', () => {
  it('applique jetons et attributs au document', () => {
    persistAppearanceCache({
      workspace: { theme: 'dark', textSize: 'xlarge' },
      user: { radius: 'large', motion: 'reduced', density: 'spacious' },
    })
    const merged = cachedAppearance()
    applyAppearance(merged)
    const root = document.documentElement
    expect(root.classList.contains('dark')).toBe(true)
    expect(root.style.getPropertyValue('--erp-font-scale')).toBe('1')
    expect(root.style.getPropertyValue('--radius')).toBe('0.875rem')
    expect(root.dataset.motion).toBe('reduced')
    expect(root.getAttribute('data-ui-density')).toBe('spacious')
    expect(root.style.getPropertyValue('--sidebar-width')).toBe('240px')
  })

  it('échelle texte : rem root = 16×scale (pas 13×scale)', () => {
    applyAppearance({ ...cachedAppearance(), textSize: 'normal' })
    expect(document.documentElement.style.getPropertyValue('--erp-font-scale')).toBe('0.875')
    applyAppearance({ ...cachedAppearance(), textSize: 'small' })
    expect(document.documentElement.style.getPropertyValue('--erp-font-scale')).toBe('0.8125')
  })

  it('body = 0.9286rem → 13px at normal, 12/14/15 at small/large/xlarge', () => {
    // happy-dom does not always recompute calc(16px * var(--erp-font-scale));
    // set the rem root explicitly to the same contract as index.css, then assert body.
    document.body.style.fontSize = '0.9286rem'

    const cases: Array<{ size: 'small' | 'normal' | 'large' | 'xlarge'; px: number }> = [
      { size: 'small', px: 12 },
      { size: 'normal', px: 13 },
      { size: 'large', px: 14 },
      { size: 'xlarge', px: 15 },
    ]
    for (const { size, px } of cases) {
      applyAppearance({ ...cachedAppearance(), textSize: size })
      const scale = Number.parseFloat(
        document.documentElement.style.getPropertyValue('--erp-font-scale'),
      )
      expect(scale).toBeCloseTo(TEXT_SIZE_PX[size] / 16, 5)
      // Rem root contract: 16px × scale
      document.documentElement.style.fontSize = `${16 * scale}px`
      const bodyPx = Number.parseFloat(getComputedStyle(document.body).fontSize)
      expect(bodyPx).toBeCloseTo(px, 0)
    }
  })

  it('accent appliqué via --primary, retiré quand retour marque', () => {
    applyAppearance({ ...cachedAppearance(), accentColor: '#2563eb' })
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('#2563eb')
    applyAppearance({ ...cachedAppearance(), accentColor: null })
    expect(document.documentElement.style.getPropertyValue('--primary')).toBe('')
  })

  it('le cache lu par le script de boot (erp_appearance_v1) est réappliqué tel quel', () => {
    // Contrat du boot index.html : même clé, même forme {workspace, user}.
    const raw = window.localStorage.getItem('erp_appearance_v1')
    expect(raw).toBeTruthy()
    const parsed = JSON.parse(raw!) as { workspace: unknown; user: unknown }
    expect(sanitizeAppearance(parsed.workspace)).toEqual({ theme: 'dark', textSize: 'xlarge' })
    // Fusion du cache = ce que le boot affiche dès le premier paint.
    expect(cachedAppearance().theme).toBe('dark')
    expect(cachedAppearance().textSize).toBe('xlarge')
  })
})
