import { useSyncExternalStore } from 'react'

import { colorOption, type IdeaColorOption } from '@/lib/idea-dump-constants'
import type { IdeaNoteColor } from '@/lib/idea-dump-storage'
import { getThemeMode, subscribeTheme, type ThemeMode } from '@/lib/theme'

/** Couleurs Notes & Docs adaptées au thème sombre (fonds teintés sur zinc neutre). */
const IDEA_DUMP_DARK_PALETTE: Record<IdeaNoteColor, Partial<IdeaColorOption>> = {
  none: {
    cardBg: '#1a1a1a',
    editorBg: '#141414',
    editorAccent: '#262626',
    iconBg: '#333333',
    iconColor: '#a3a3a3',
    text: '#fafafa',
    editorText: '#d4d4d4',
    muted: '#737373',
  },
  yellow: {
    cardBg: '#1f1b0f',
    editorBg: '#16140c',
    editorAccent: '#2d2814',
    iconBg: '#3d3420',
    iconColor: '#e8c84a',
    text: '#f5e6b8',
    editorText: '#d4c9a0',
    muted: '#9a8f60',
  },
  pink: {
    cardBg: '#1f1218',
    editorBg: '#181016',
    editorAccent: '#2e1a24',
    iconBg: '#4a2438',
    iconColor: '#f0a8d0',
    text: '#f5d4e6',
    editorText: '#d4a8bc',
    muted: '#9a7088',
  },
  blue: {
    cardBg: '#101820',
    editorBg: '#0e141c',
    editorAccent: '#1a2838',
    iconBg: '#1e3a52',
    iconColor: '#7ec8f8',
    text: '#c8e4f8',
    editorText: '#a8c0d8',
    muted: '#6888a8',
  },
  mint: {
    cardBg: '#101a14',
    editorBg: '#0e1612',
    editorAccent: '#1a2e22',
    iconBg: '#1e4030',
    iconColor: '#6ed8a8',
    text: '#c5ebd9',
    editorText: '#a0c8b0',
    muted: '#688878',
  },
  lavender: {
    cardBg: '#18141f',
    editorBg: '#141018',
    editorAccent: '#262038',
    iconBg: '#3a3058',
    iconColor: '#c4b0ff',
    text: '#ddd4f5',
    editorText: '#b8b0d0',
    muted: '#8880a8',
  },
  peach: {
    cardBg: '#1f1610',
    editorBg: '#18120e',
    editorAccent: '#2e2218',
    iconBg: '#4a3020',
    iconColor: '#ffc9a8',
    text: '#f5d9c8',
    editorText: '#d4b8a8',
    muted: '#9a8070',
  },
}

export function ideaDumpPaletteForTheme(
  palette: IdeaColorOption,
  isDark: boolean,
): IdeaColorOption {
  if (!isDark) return palette
  const patch = IDEA_DUMP_DARK_PALETTE[palette.id]
  return patch ? { ...palette, ...patch } : palette
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeTheme, getThemeMode, (): ThemeMode => 'light')
}

export function useIsDarkMode(): boolean {
  return useThemeMode() === 'dark'
}

export function useIdeaDumpPalette(colorId: IdeaNoteColor): IdeaColorOption {
  const isDark = useIsDarkMode()
  return ideaDumpPaletteForTheme(colorOption(colorId), isDark)
}
