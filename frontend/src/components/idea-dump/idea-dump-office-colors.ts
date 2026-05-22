/**
 * Palettes inspirées de Microsoft Office (Word) — 10 colonnes × 6 nuances + couleurs standard.
 * Chaque colonne = une teinte, chaque ligne = du plus clair (haut) au plus foncé (bas).
 */

const THEME_COLUMNS: string[][] = [
  ['#FFFFFF', '#F2F2F2', '#D8D8D8', '#BFBFBF', '#A5A5A5', '#7F7F7F'],
  ['#000000', '#7F7F7F', '#595959', '#3F3F3F', '#262626', '#0C0C0C'],
  ['#E7E6E6', '#D0CECE', '#AEABAA', '#767171', '#3A3838', '#161616'],
  ['#44546A', '#8497B0', '#637696', '#364152', '#222B35', '#0E1114'],
  ['#4472C4', '#B4C7E7', '#8FAADC', '#2F5597', '#1F3864', '#13264D'],
  ['#ED7D31', '#F8CBAD', '#F4B084', '#C55A11', '#833C0B', '#5A2908'],
  ['#A5A5A5', '#DBDBDB', '#C9C9C9', '#7C7C7C', '#525252', '#393939'],
  ['#FFC000', '#FFE699', '#FFD966', '#BF8F00', '#806000', '#5A4300'],
  ['#5B9BD5', '#BDD7EE', '#9DC3E6', '#2E75B6', '#1F4E79', '#16365A'],
  ['#70AD47', '#C6E0B4', '#A9D18E', '#548235', '#375623', '#274016'],
]

/** Grille 6 lignes × 10 colonnes (affichage Office). */
export function buildOfficeThemeGrid(columns: string[][]): string[][] {
  const rowCount = columns[0]?.length ?? 0
  return Array.from({ length: rowCount }, (_, row) => columns.map((col) => col[row]!))
}

export const OFFICE_TEXT_THEME_GRID = buildOfficeThemeGrid(THEME_COLUMNS)

/** Couleurs standard (ligne du bas dans Office). */
export const OFFICE_STANDARD_COLORS: string[] = [
  '#C00000',
  '#FF0000',
  '#FFC000',
  '#FFFF00',
  '#92D050',
  '#00B050',
  '#00B0F0',
  '#0070C0',
  '#002060',
  '#7030A0',
]

/** Surlignage — pastels par colonne (6 × 10). */
const HIGHLIGHT_COLUMNS: string[][] = [
  ['#FFFFFE', '#FFFFCC', '#FFFE99', '#FFFD66', '#FFFC33', '#FFFF00'],
  ['#F2F2F2', '#E6E6E6', '#D9D9D9', '#CCCCCC', '#BFBFBF', '#B3B3B3'],
  ['#FCE4D6', '#F8CBAD', '#F4B183', '#F09663', '#EC7644', '#E84C25'],
  ['#FFF2CC', '#FFE699', '#FFD966', '#FFCD33', '#FFC000', '#FFB300'],
  ['#E2EFDA', '#C6E0B4', '#A9D18E', '#8DC472', '#70AD47', '#548235'],
  ['#DDEBF7', '#BDD7EE', '#9DC3E6', '#7EB3DE', '#5B9BD5', '#2E75B6'],
  ['#EDEDED', '#DBDBDB', '#C9C9C9', '#B7B7B7', '#A5A5A5', '#939393'],
  ['#FCE4EC', '#F8BBD9', '#F48FB1', '#F06292', '#EC407A', '#E91E63'],
  ['#E8EAF6', '#C5CAE9', '#9FA8DA', '#7986CB', '#5C6BC0', '#3F51B5'],
  ['#E0F2F1', '#B2DFDB', '#80CBC4', '#4DB6AC', '#26A69A', '#009688'],
]

export const OFFICE_HIGHLIGHT_THEME_GRID = buildOfficeThemeGrid(HIGHLIGHT_COLUMNS)

export const OFFICE_STANDARD_HIGHLIGHTS: string[] = [
  '#FFFF00',
  '#00FF00',
  '#00FFFF',
  '#FF00FF',
  '#FF0000',
  '#0000FF',
  '#008000',
  '#008080',
  '#800080',
  '#800000',
]

/** Couleur « Automatique » — alignée sur le texte éditeur Idea dump. */
export const OFFICE_AUTOMATIC_TEXT = '#5C6573'
