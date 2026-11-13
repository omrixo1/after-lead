/** Native mirror of packages/ui tokens (tokens.css / theme/tokens.ts): same accent, scale and radii. */
export const colors = {
  accent: '#f05a28',
  accentText: '#ffffff',
  surface0: '#f5f5f4',
  surface2: '#ffffff',
  border: '#e5e5e5',
  text: '#171717',
  textSecondary: '#737373',
  success: '#15803d',
  successSoft: '#dcfce7',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  envDevelopment: '#7c3aed',
  envReview: '#d97706',
} as const

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const

export const radius = { control: 10, card: 12, pill: 999 } as const

export const font = {
  title: { fontSize: 22, lineHeight: 28, fontWeight: '600' as const },
  section: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
  body: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12, lineHeight: 16 },
  mono: { fontFamily: 'monospace', fontSize: 13 },
} as const

/** Scanner screens: large touch targets for gloved hands. */
export const touch = { minHeight: 56 } as const
