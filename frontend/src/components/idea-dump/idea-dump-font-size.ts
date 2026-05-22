import { Extension } from '@tiptap/core'

const SIZE_UNIT_RE = /^(\d+(?:\.\d+)?)\s*(px|pt|rem|em|%)$/i

/** "15", "15px", "1.2 rem" → valeur CSS ; null si invalide. */
export function normalizeFontSizeInput(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  const withUnit = t.match(SIZE_UNIT_RE)
  if (withUnit) return `${withUnit[1]}${withUnit[2].toLowerCase()}`
  const numOnly = t.match(/^(\d+(?:\.\d+)?)$/)
  if (numOnly) return `${numOnly[1]}px`
  return null
}

export function formatFontSizeLabel(size: string): string {
  const m = size.match(/^(\d+(?:\.\d+)?)(px|pt|rem|em|%)$/i)
  if (m) return `${m[1]} ${m[2].toLowerCase()}`
  return size
}

export function fontSizeInputFromValue(size: string): string {
  const m = size.match(/^(\d+(?:\.\d+)?)(px|pt|rem|em|%)$/i)
  return m ? m[1] : size
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (size: string) => ReturnType
      unsetFontSize: () => ReturnType
    }
  }
}

export const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() {
    return { types: ['textStyle'] }
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize?.replace(/['"]+/g, '') || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {}
              return { style: `font-size: ${attributes.fontSize}` }
            },
          },
        },
      },
    ]
  },
  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    }
  },
})
