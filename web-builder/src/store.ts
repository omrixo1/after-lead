import { create } from 'zustand'
import { temporal } from 'zundo'

import { BLOCK_REGISTRY, type BlockType } from '@/blocks/registry'
import { buildStandaloneTemplates } from '@/lib/standalone-templates'
import { defaultTheme } from '@/lib/theme-style'
import { isFixedSectionType } from '@/lib/sections'
import { SECTION_REGISTRY, type SectionType } from '@/registry'
import { templateInsertIndex } from '@/lib/insert-template-section'
import { sectionFromVariant } from '@/lib/section-from-variant'
import { createBlockId } from '@/lib/utils'
import type { Block, DeviceMode, EditorState, Section, Selection, Template, Theme } from '@/types'
import type { SectionVariant } from '@/types/section-variant'

type EditorActions = {
  setPageContext: (ctx: import('@/types').PageContext | null) => void
  loadEditorState: (payload: {
    templates: Template[]
    activeTemplateId: string
    theme: Theme
  }) => void
  select: (selection: Selection | null) => void
  setDevice: (device: DeviceMode) => void
  switchTemplate: (templateId: string) => void
  updateTheme: (theme: Partial<Theme>) => void
  updateSectionProps: (sectionId: string, props: Record<string, unknown>) => void
  updateBlockProps: (sectionId: string, blockId: string, props: Record<string, unknown>) => void
  addSection: (type: SectionType, templateIndex?: number) => void
  insertSectionFromVariant: (
    sectionType: SectionType,
    variant: SectionVariant,
    templateIndex?: number,
  ) => void
  removeSection: (sectionId: string) => void
  moveSection: (fromIndex: number, toIndex: number) => void
  addBlock: (sectionId: string, type: BlockType) => void
  removeBlock: (sectionId: string, blockId: string) => void
  moveBlock: (sectionId: string, fromIndex: number, toIndex: number) => void
}

export type EditorStore = EditorState & EditorActions

function mkBlock(type: BlockType): Block {
  const entry = BLOCK_REGISTRY[type]
  return { id: createBlockId(), type, props: { ...entry.defaults } }
}

function mkSection(type: SectionType, blocks: Block[] = []): Section {
  const entry = SECTION_REGISTRY[type]
  return { id: createBlockId(), type, props: { ...entry.defaults }, blocks }
}

function getActiveTemplate(state: EditorState): Template | undefined {
  return state.templates.find((t) => t.id === state.activeTemplateId)
}

function updateTemplate(
  templates: Template[],
  activeTemplateId: string,
  updater: (template: Template) => Template,
): Template[] {
  return templates.map((t) => (t.id === activeTemplateId ? updater(t) : t))
}

function isFixedSection(type: string) {
  return isFixedSectionType(type)
}

function middleSectionIndices(sections: Section[]) {
  return sections
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !isFixedSection(s.type))
    .map(({ i }) => i)
}

const standaloneTemplates = buildStandaloneTemplates()

export const useEditorStore = create<EditorStore>()(
  temporal(
    (set) => ({
      templates: standaloneTemplates,
      activeTemplateId: standaloneTemplates[0]?.id ?? 'home',
      selected: null,
      device: 'desktop',
      theme: defaultTheme,
      pageContext: null,

      setPageContext: (pageContext) => set({ pageContext }),

      loadEditorState: (payload) =>
        set({
          templates: payload.templates,
          activeTemplateId: payload.activeTemplateId,
          theme: payload.theme,
          selected: null,
        }),

      select: (selection) => set({ selected: selection }),

      setDevice: (device) => set({ device }),

      switchTemplate: (templateId) =>
        set({ activeTemplateId: templateId, selected: null }),

      updateTheme: (patch) =>
        set((state) => ({
          theme: {
            ...state.theme,
            ...patch,
            colors: patch.colors
              ? { ...state.theme.colors, ...patch.colors }
              : state.theme.colors,
            fonts: patch.fonts
              ? { ...state.theme.fonts, ...patch.fonts }
              : state.theme.fonts,
          },
        })),

      updateSectionProps: (sectionId, props) =>
        set((state) => ({
          templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
            ...t,
            sections: t.sections.map((s) =>
              s.id === sectionId ? { ...s, props } : s,
            ),
          })),
        })),

      updateBlockProps: (sectionId, blockId, props) =>
        set((state) => ({
          templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
            ...t,
            sections: t.sections.map((s) =>
              s.id === sectionId
                ? {
                    ...s,
                    blocks: s.blocks.map((b) =>
                      b.id === blockId ? { ...b, props } : b,
                    ),
                  }
                : s,
            ),
          })),
        })),

      addSection: (type, templateIndex) =>
        set((state) => {
          if (isFixedSectionType(type)) return state
          const section = mkSection(type)
          return {
            templates: updateTemplate(state.templates, state.activeTemplateId, (t) => {
              const insertAt =
                templateIndex === undefined
                  ? templateInsertIndex(t.sections, t.sections.filter((s) => !isFixedSection(s.type)).length)
                  : templateInsertIndex(t.sections, templateIndex)
              const sections = [...t.sections]
              sections.splice(insertAt, 0, section)
              return { ...t, sections }
            }),
            selected: { kind: 'section', id: section.id },
          }
        }),

      insertSectionFromVariant: (sectionType, variant, templateIndex) =>
        set((state) => {
          if (isFixedSectionType(sectionType)) return state
          const section = sectionFromVariant(sectionType, variant)
          return {
            templates: updateTemplate(state.templates, state.activeTemplateId, (t) => {
              const insertAt =
                templateIndex === undefined
                  ? templateInsertIndex(t.sections, t.sections.filter((s) => !isFixedSection(s.type)).length)
                  : templateInsertIndex(t.sections, templateIndex)
              const sections = [...t.sections]
              sections.splice(insertAt, 0, section)
              return { ...t, sections }
            }),
            selected: { kind: 'section', id: section.id },
          }
        }),

      removeSection: (sectionId) =>
        set((state) => {
          const template = getActiveTemplate(state)
          const section = template?.sections.find((s) => s.id === sectionId)
          if (!section || isFixedSection(section.type)) return state
          return {
            templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
              ...t,
              sections: t.sections.filter((s) => s.id !== sectionId),
            })),
            selected: null,
          }
        }),

      moveSection: (fromIndex, toIndex) =>
        set((state) => ({
          templates: updateTemplate(state.templates, state.activeTemplateId, (t) => {
            const sections = [...t.sections]
            const headerIdx = sections.findIndex((s) => s.type === 'header')
            const footerIdx = sections.findIndex((s) => s.type === 'footer')
            if (
              fromIndex <= headerIdx ||
              fromIndex >= footerIdx ||
              toIndex <= headerIdx ||
              toIndex >= footerIdx
            ) {
              return t
            }
            const [moved] = sections.splice(fromIndex, 1)
            sections.splice(toIndex, 0, moved)
            return { ...t, sections }
          }),
        })),

      addBlock: (sectionId, type) =>
        set((state) => {
          const block = mkBlock(type)
          return {
            templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
              ...t,
              sections: t.sections.map((s) =>
                s.id === sectionId ? { ...s, blocks: [...s.blocks, block] } : s,
              ),
            })),
            selected: { kind: 'block', sectionId, id: block.id },
          }
        }),

      removeBlock: (sectionId, blockId) =>
        set((state) => ({
          templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
            ...t,
            sections: t.sections.map((s) =>
              s.id === sectionId
                ? { ...s, blocks: s.blocks.filter((b) => b.id !== blockId) }
                : s,
            ),
          })),
          selected: null,
        })),

      moveBlock: (sectionId, fromIndex, toIndex) =>
        set((state) => ({
          templates: updateTemplate(state.templates, state.activeTemplateId, (t) => ({
            ...t,
            sections: t.sections.map((s) => {
              if (s.id !== sectionId) return s
              const blocks = [...s.blocks]
              const [moved] = blocks.splice(fromIndex, 1)
              blocks.splice(toIndex, 0, moved)
              return { ...s, blocks }
            }),
          })),
        })),
    }),
    {
      limit: 80,
      partialize: (state) => ({
        templates: state.templates,
        activeTemplateId: state.activeTemplateId,
        theme: state.theme,
      }),
    },
  ),
)

export function useActiveTemplate() {
  return useEditorStore((s) => s.templates.find((t) => t.id === s.activeTemplateId))
}

export { middleSectionIndices, isFixedSection }
