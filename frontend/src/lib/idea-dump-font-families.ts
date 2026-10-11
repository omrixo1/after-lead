export type IdeaFontFamilyOption = { label: string; value: string }

export type IdeaFontFamilyGroup = {
  label: string
  fonts: IdeaFontFamilyOption[]
}

/** Valeur vide = police par défaut de l’app (Nunito). */
export const IDEA_DUMP_FONT_FAMILY_GROUPS: IdeaFontFamilyGroup[] = [
  {
    label: 'Général',
    fonts: [
      { label: 'Nunito', value: '' },
      { label: 'Inter', value: "'Inter Variable', Inter, sans-serif" },
      { label: 'Geist', value: "'Geist Variable', Geist, sans-serif" },
      { label: 'Roboto', value: 'Roboto, sans-serif' },
      { label: 'Open Sans', value: "'Open Sans', sans-serif" },
      { label: 'Poppins', value: 'Poppins, sans-serif' },
      { label: 'DM Sans', value: "'DM Sans', sans-serif" },
      { label: 'Source Sans 3', value: "'Source Sans 3', sans-serif" },
      { label: 'Montserrat', value: 'Montserrat, sans-serif' },
      { label: 'Raleway', value: 'Raleway, sans-serif' },
      { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
      { label: 'Segoe UI', value: "'Segoe UI', system-ui, sans-serif" },
    ],
  },
  {
    label: 'Serif',
    fonts: [
      { label: 'Georgia', value: 'Georgia, serif' },
      { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
      { label: 'Lora', value: 'Lora, serif' },
      { label: 'Merriweather', value: 'Merriweather, serif' },
      { label: 'Playfair Display', value: "'Playfair Display', serif" },
      { label: 'Amiri (Latin)', value: 'Amiri, serif' },
    ],
  },
  {
    label: 'Monospace',
    fonts: [
      { label: 'Roboto Mono', value: "'Roboto Mono', ui-monospace, monospace" },
      { label: 'Courier New', value: "'Courier New', Courier, monospace" },
      { label: 'Monospace', value: 'ui-monospace, monospace' },
    ],
  },
  {
    label: 'Arabe',
    fonts: [
      { label: 'Noto Sans Arabic', value: "'Noto Sans Arabic', sans-serif" },
      { label: 'Cairo', value: 'Cairo, sans-serif' },
      { label: 'Tajawal', value: 'Tajawal, sans-serif' },
      { label: 'Almarai', value: 'Almarai, sans-serif' },
      { label: 'IBM Plex Sans Arabic', value: "'IBM Plex Sans Arabic', sans-serif" },
      { label: 'Noto Naskh Arabic', value: "'Noto Naskh Arabic', serif" },
      { label: 'Amiri', value: 'Amiri, serif' },
    ],
  },
  {
    label: 'Décoratif',
    fonts: [
      { label: 'Comic Sans MS', value: "'Comic Sans MS', cursive" },
      { label: 'Brush Script', value: "'Brush Script MT', cursive" },
    ],
  },
]

export const IDEA_DUMP_FONT_FAMILIES: IdeaFontFamilyOption[] =
  IDEA_DUMP_FONT_FAMILY_GROUPS.flatMap((g) => g.fonts)
