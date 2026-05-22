import {
  deriveAutoTitleFromContent,
  isHtmlContent,
  splitNoteBody,
  stripHtml,
} from '@/lib/idea-dump-html'
import type { IdeaNoteColor } from '@/lib/idea-dump-storage'

export type IdeaTimeFilter = 'all' | 'today' | 'week' | 'month'

/** Grille dossiers accueil (8 colonnes xl) : seuil « Voir tout ». */
export const IDEA_DUMP_FOLDER_GRID_COLLAPSED_MAX = 24

/** Aligné sur le backend (`IDEA_DUMP_TRASH_RETENTION_DAYS`). */
export const IDEA_DUMP_TRASH_RETENTION_DAYS = 15

export const IDEA_TIME_FILTERS: { id: IdeaTimeFilter; label: string }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'today', label: "Aujourd'hui" },
  { id: 'week', label: 'Cette semaine' },
  { id: 'month', label: 'Ce mois' },
]

export type IdeaColorOption = {
  id: IdeaNoteColor
  label: string
  cardBg: string
  /** Fond adouci pour la zone de saisie (compose). */
  editorBg: string
  /** Bandeau d’accent très léger au-dessus de l’éditeur. */
  editorAccent: string
  iconBg: string
  iconColor: string
  text: string
  /** Texte adouci dans la zone de saisie. */
  editorText: string
  muted: string
}

export const IDEA_NOTE_COLORS: IdeaColorOption[] = [
  {
    id: 'none',
    label: 'Aucune',
    cardBg: '#FFFFFF',
    editorBg: '#FAFBFC',
    editorAccent: '#E8EAED',
    iconBg: '#E5E7EB',
    iconColor: '#6B7280',
    text: '#121212',
    editorText: '#5C6573',
    muted: '#9CA3AF',
  },
  {
    id: 'yellow',
    label: 'Jaune',
    cardBg: '#FFF6C8',
    editorBg: '#FFFDF5',
    editorAccent: '#F5E6A8',
    iconBg: '#FFE566',
    iconColor: '#8A6F00',
    text: '#4A3D00',
    editorText: '#7A6F4A',
    muted: '#A89868',
  },
  {
    id: 'pink',
    label: 'Rose',
    cardBg: '#FFE8F2',
    editorBg: '#FFF9FC',
    editorAccent: '#F5D4E6',
    iconBg: '#FFB3D9',
    iconColor: '#9E2468',
    text: '#5C1838',
    editorText: '#8A5C72',
    muted: '#B0889A',
  },
  {
    id: 'blue',
    label: 'Bleu',
    cardBg: '#E3F4FF',
    editorBg: '#F5FAFF',
    editorAccent: '#C8E4F8',
    iconBg: '#8ECDFA',
    iconColor: '#1565A8',
    text: '#0D3D66',
    editorText: '#4A6B85',
    muted: '#7A95AD',
  },
  {
    id: 'mint',
    label: 'Menthe',
    cardBg: '#E4F7EE',
    editorBg: '#F6FCF9',
    editorAccent: '#C5EBD9',
    iconBg: '#8EDFC0',
    iconColor: '#1B7A52',
    text: '#0F4A32',
    editorText: '#4A7562',
    muted: '#7A9E8E',
  },
  {
    id: 'lavender',
    label: 'Lavande',
    cardBg: '#EEE8FF',
    editorBg: '#FAF8FF',
    editorAccent: '#DDD4F5',
    iconBg: '#C4B0FF',
    iconColor: '#5B3FA8',
    text: '#352060',
    editorText: '#6B6085',
    muted: '#9A90B0',
  },
  {
    id: 'peach',
    label: 'Pêche',
    cardBg: '#FFEDE3',
    editorBg: '#FFFAF7',
    editorAccent: '#F5D9C8',
    iconBg: '#FFC9A8',
    iconColor: '#B84E18',
    text: '#6B3010',
    editorText: '#8A6555',
    muted: '#B09588',
  },
]

export function colorOption(id: IdeaNoteColor): IdeaColorOption {
  return IDEA_NOTE_COLORS.find((c) => c.id === id) ?? IDEA_NOTE_COLORS[0]!
}

export function noteTitle(body: string): string {
  const { title, content } = splitNoteBody(body)
  let line = title.trim()
  if (!line && content.trim()) {
    line = deriveAutoTitleFromContent(content, 48)
  }
  if (!line) return 'Sans titre'
  if (line.length <= 48) return line
  return `${line.slice(0, 45)}…`
}

export function notePreview(body: string): string {
  const { content } = splitNoteBody(body)
  if (!content.trim()) return ''
  const text = isHtmlContent(content) ? stripHtml(content) : content.trim()
  if (!text) return ''
  if (text.length <= 140) return text
  return `${text.slice(0, 137)}…`
}

export function formatNoteDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso))
}

export function formatReminderLabel(iso: string): string {
  const d = new Date(iso)
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  }).format(d)
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(d)
  const cap = day.charAt(0).toUpperCase() + day.slice(1)
  return `${time}, ${cap}`
}

export function formatMonthYear(d: Date): string {
  const raw = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(d)
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

/** Police de l’app (--font-sans dans index.css). */
export const IDEA_DUMP_DEFAULT_FONT_LABEL = 'Nunito'

import { IDEA_DUMP_FONT_FAMILIES } from '@/lib/idea-dump-font-families'

export type { IdeaFontFamilyOption, IdeaFontFamilyGroup } from '@/lib/idea-dump-font-families'
export {
  IDEA_DUMP_FONT_FAMILIES,
  IDEA_DUMP_FONT_FAMILY_GROUPS,
} from '@/lib/idea-dump-font-families'

const DEFAULT_FONT_KEYS = new Set(['nunito', 'nunito variable'])

export function primaryFontName(fontFamily: string): string {
  const first = fontFamily.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '') ?? ''
  return first || IDEA_DUMP_DEFAULT_FONT_LABEL
}

export function isIdeaDumpDefaultFontFamily(fontFamily: string): boolean {
  if (!fontFamily) return true
  const key =
    fontFamily.split(',')[0]?.trim().toLowerCase().replace(/^['"]|['"]$/g, '') ?? ''
  return DEFAULT_FONT_KEYS.has(key)
}

export function resolveIdeaDumpFontFamilyLabel(fontFamily: string): string {
  if (isIdeaDumpDefaultFontFamily(fontFamily)) return IDEA_DUMP_DEFAULT_FONT_LABEL
  const preset = IDEA_DUMP_FONT_FAMILIES.find((f) => f.value === fontFamily)
  if (preset) return preset.label
  return primaryFontName(fontFamily)
}

export function ideaDumpFontRadioValue(fontFamily: string): string {
  if (isIdeaDumpDefaultFontFamily(fontFamily)) return ''
  return fontFamily
}
