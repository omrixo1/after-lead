import type { Editor } from '@tiptap/react'
import { Ban, Highlighter, Palette, Type } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import {
  OFFICE_AUTOMATIC_TEXT,
  OFFICE_HIGHLIGHT_THEME_GRID,
  OFFICE_STANDARD_COLORS,
  OFFICE_STANDARD_HIGHLIGHTS,
  OFFICE_TEXT_THEME_GRID,
} from '@/components/idea-dump/idea-dump-office-colors'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  loadRecentOfficeColors,
  pushRecentOfficeColor,
} from '@/lib/idea-dump-recent-colors'
import { cn } from '@/lib/utils'

type IdeaDumpOfficeColorPickerProps = {
  editor: Editor
  currentTextColor: string
  currentHighlight: string
}

const SWATCH = 'size-4 shrink-0 rounded-[3px] border transition-transform hover:scale-105'
const SWATCH_SELECTED = 'ring-2 ring-[#1F2937]/35 ring-offset-1 dark:ring-foreground/40'

function SectionLabel({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p
      className={cn(
        'mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#9CA3AF]',
        className,
      )}
    >
      {children}
    </p>
  )
}

function ColorSwatch({
  color,
  selected,
  onClick,
}: {
  color: string
  selected?: boolean
  onClick: () => void
}) {
  const light = ['#FFFFFF', '#FFFFFE', '#F2F2F2'].includes(color.toUpperCase())
  return (
    <button
      type="button"
      title={color}
      aria-label={color}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        SWATCH,
        light ? 'border-[#E8EAED]' : 'border-transparent',
        selected && SWATCH_SELECTED,
      )}
      style={{ backgroundColor: color }}
    />
  )
}

function ThemeGrid({
  rows,
  selected,
  onSelect,
}: {
  rows: string[][]
  selected: string
  onSelect: (hex: string) => void
}) {
  return (
    <div className="flex flex-col gap-[2px]">
      {rows.map((row, ri) => (
        <div key={ri} className="flex gap-[2px]">
          {row.map((hex) => (
            <ColorSwatch
              key={`${ri}-${hex}`}
              color={hex}
              selected={selected.toUpperCase() === hex.toUpperCase()}
              onClick={() => onSelect(hex)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}

function StandardRow({
  colors,
  selected,
  onSelect,
}: {
  colors: string[]
  selected: string
  onSelect: (hex: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-[2px]">
      {colors.map((hex) => (
        <ColorSwatch
          key={hex}
          color={hex}
          selected={selected.toUpperCase() === hex.toUpperCase()}
          onClick={() => onSelect(hex)}
        />
      ))}
    </div>
  )
}

function QuickOption({
  selected,
  onClick,
  preview,
  label,
  className,
}: {
  selected?: boolean
  onClick: () => void
  preview: React.ReactNode
  label: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs text-[#1F2937] transition-colors',
        'border-[#E8EAED] hover:bg-[#F5F6F8] dark:border-border dark:text-foreground dark:hover:bg-muted/50',
        selected && 'border-[#1F2937]/15 bg-[#F5F6F8] ring-1 ring-[#1F2937]/10 dark:border-border dark:bg-muted/40',
        className,
      )}
    >
      {preview}
      <span className="font-medium">{label}</span>
    </button>
  )
}

/** Bloc Office : option rapide + grille thème dans un même cadre. */
function ThemeColorBlock({
  quickOption,
  themeLabel,
  themeGrid,
}: {
  quickOption: React.ReactNode
  themeLabel: string
  themeGrid: React.ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#E8EAED] dark:border-border">
      {quickOption}
      <div className="border-t border-[#E8EAED] bg-[#FAFBFC] px-2 pb-2 pt-1.5 dark:border-border dark:bg-muted/20">
        <SectionLabel className="mb-1">{themeLabel}</SectionLabel>
        {themeGrid}
      </div>
    </div>
  )
}

function PanelFooter({
  onCustom,
  onClear,
  clearLabel,
}: {
  onCustom: () => void
  onClear?: () => void
  clearLabel?: string
}) {
  return (
    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E8EAED] pt-2.5 dark:border-border">
      <button
        type="button"
        onClick={onCustom}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#525866] hover:text-[#1F2937] dark:text-muted-foreground dark:hover:text-foreground"
      >
        <Palette className="size-3.5" />
        Personnalisée
      </button>
      {onClear ? (
        <button
          type="button"
          onClick={onClear}
          className="text-[11px] text-[#9CA3AF] hover:text-[#1F2937] dark:hover:text-foreground"
        >
          {clearLabel ?? 'Réinitialiser'}
        </button>
      ) : null}
    </div>
  )
}

function RecentColorsRow({
  colors,
  selected,
  onSelect,
}: {
  colors: string[]
  selected: string
  onSelect: (hex: string) => void
}) {
  if (colors.length === 0) return null
  return (
    <div>
      <SectionLabel>Récentes</SectionLabel>
      <StandardRow colors={colors} selected={selected} onSelect={onSelect} />
    </div>
  )
}

function TextColorPanel({
  editor,
  currentTextColor,
  customInputRef,
  customValue,
  onCustomChange,
  recentColors,
  onPickColor,
}: {
  editor: Editor
  currentTextColor: string
  customInputRef: React.RefObject<HTMLInputElement | null>
  customValue: string
  onCustomChange: (hex: string) => void
  recentColors: string[]
  onPickColor: (hex: string) => void
}) {
  const isAutomatic =
    !currentTextColor ||
    currentTextColor.toUpperCase() === OFFICE_AUTOMATIC_TEXT.toUpperCase()

  const pick = (hex: string) => {
    onPickColor(hex)
    editor.chain().focus().setColor(hex).run()
  }

  return (
    <div className="space-y-3 pt-3">
      <RecentColorsRow colors={recentColors} selected={currentTextColor} onSelect={pick} />
      <ThemeColorBlock
        themeLabel="Thème"
        quickOption={
          <QuickOption
            selected={isAutomatic}
            label="Automatique"
            onClick={() => editor.chain().focus().setColor(OFFICE_AUTOMATIC_TEXT).run()}
            className={cn(
              'rounded-none border-0 shadow-none ring-0',
              isAutomatic && 'bg-[#F5F6F8] dark:bg-muted/40',
            )}
            preview={
              <span
                className="flex size-6 items-center justify-center rounded-md border border-[#E8EAED] bg-white text-sm font-bold dark:border-border dark:bg-card"
                style={{ color: OFFICE_AUTOMATIC_TEXT }}
              >
                A
              </span>
            }
          />
        }
        themeGrid={
          <ThemeGrid
            rows={OFFICE_TEXT_THEME_GRID}
            selected={currentTextColor}
            onSelect={pick}
          />
        }
      />

      <div>
        <SectionLabel>Standard</SectionLabel>
        <StandardRow colors={OFFICE_STANDARD_COLORS} selected={currentTextColor} onSelect={pick} />
      </div>

      <PanelFooter
        onCustom={() => customInputRef.current?.click()}
        onClear={() => editor.chain().focus().unsetColor().run()}
        clearLabel="Par défaut"
      />
      <input
        ref={customInputRef}
        type="color"
        value={customValue}
        className="sr-only"
        onChange={(e) => onCustomChange(e.target.value)}
      />
    </div>
  )
}

function HighlightColorPanel({
  editor,
  currentHighlight,
  customInputRef,
  customValue,
  onCustomChange,
  recentColors,
  onPickColor,
}: {
  editor: Editor
  currentHighlight: string
  customInputRef: React.RefObject<HTMLInputElement | null>
  customValue: string
  onCustomChange: (hex: string) => void
  recentColors: string[]
  onPickColor: (hex: string) => void
}) {
  const noHighlight = !currentHighlight

  const pick = (hex: string) => {
    onPickColor(hex)
    editor.chain().focus().toggleHighlight({ color: hex }).run()
  }

  return (
    <div className="space-y-3 pt-3">
      <RecentColorsRow colors={recentColors} selected={currentHighlight} onSelect={pick} />
      <ThemeColorBlock
        themeLabel="Thème"
        quickOption={
          <QuickOption
            selected={noHighlight}
            label="Sans surbrillance"
            onClick={() => editor.chain().focus().unsetHighlight().run()}
            className={cn(
              'rounded-none border-0 shadow-none ring-0',
              noHighlight && 'bg-[#F5F6F8] dark:bg-muted/40',
            )}
            preview={
              <span className="flex size-6 items-center justify-center rounded-md border border-dashed border-[#D1D5DB] bg-[#FAFBFC] text-[10px] font-semibold text-[#9CA3AF] dark:border-border dark:bg-muted/30">
                <Ban className="size-3.5" />
              </span>
            }
          />
        }
        themeGrid={
          <ThemeGrid
            rows={OFFICE_HIGHLIGHT_THEME_GRID}
            selected={currentHighlight}
            onSelect={pick}
          />
        }
      />

      <div>
        <SectionLabel>Standard</SectionLabel>
        <StandardRow colors={OFFICE_STANDARD_HIGHLIGHTS} selected={currentHighlight} onSelect={pick} />
      </div>

      <PanelFooter onCustom={() => customInputRef.current?.click()} />
      <input
        ref={customInputRef}
        type="color"
        value={customValue}
        className="sr-only"
        onChange={(e) => onCustomChange(e.target.value)}
      />
    </div>
  )
}

export function IdeaDumpOfficeColorPicker({
  editor,
  currentTextColor,
  currentHighlight,
}: IdeaDumpOfficeColorPickerProps) {
  const { user } = useAuth()
  const tenantId = user?.tenantId
  const userId = user?.id ?? 'anonymous'

  const textInputRef = useRef<HTMLInputElement>(null)
  const highlightInputRef = useRef<HTMLInputElement>(null)
  const [customText, setCustomText] = useState('#5C6573')
  const [customHighlight, setCustomHighlight] = useState('#FFF9E6')
  const [tab, setTab] = useState<'text' | 'highlight'>('text')
  const [recentText, setRecentText] = useState<string[]>([])
  const [recentHighlight, setRecentHighlight] = useState<string[]>([])

  useEffect(() => {
    const store = loadRecentOfficeColors(tenantId, userId)
    setRecentText(store.text)
    setRecentHighlight(store.highlight)
  }, [tenantId, userId])

  const rememberTextColor = useCallback(
    (hex: string) => {
      setRecentText(pushRecentOfficeColor(tenantId, userId, 'text', hex))
    },
    [tenantId, userId],
  )

  const rememberHighlightColor = useCallback(
    (hex: string) => {
      setRecentHighlight(pushRecentOfficeColor(tenantId, userId, 'highlight', hex))
    },
    [tenantId, userId],
  )

  return (
    <div className="w-[228px] select-none">
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'text' | 'highlight')}>
        <TabsList className="grid h-9 w-full grid-cols-2 rounded-lg bg-[#F5F6F8] p-0.5 dark:bg-muted/40">
          <TabsTrigger
            value="text"
            className="gap-1.5 rounded-md text-xs data-[state=active]:bg-white data-[state=active]:text-[#121212] data-[state=active]:shadow-sm dark:data-[state=active]:bg-card dark:data-[state=active]:text-foreground"
          >
            <Type className="size-3.5" />
            Texte
          </TabsTrigger>
          <TabsTrigger
            value="highlight"
            className="gap-1.5 rounded-md text-xs data-[state=active]:bg-white data-[state=active]:text-[#121212] data-[state=active]:shadow-sm dark:data-[state=active]:bg-card dark:data-[state=active]:text-foreground"
          >
            <Highlighter className="size-3.5" />
            Surlignage
          </TabsTrigger>
        </TabsList>

        <TabsContent value="text" className="mt-0 outline-none">
          <TextColorPanel
            editor={editor}
            currentTextColor={currentTextColor}
            customInputRef={textInputRef}
            customValue={customText}
            recentColors={recentText}
            onPickColor={rememberTextColor}
            onCustomChange={(hex) => {
              setCustomText(hex)
              rememberTextColor(hex)
              editor.chain().focus().setColor(hex).run()
            }}
          />
        </TabsContent>

        <TabsContent value="highlight" className="mt-0 outline-none">
          <HighlightColorPanel
            editor={editor}
            currentHighlight={currentHighlight}
            customInputRef={highlightInputRef}
            customValue={customHighlight}
            recentColors={recentHighlight}
            onPickColor={rememberHighlightColor}
            onCustomChange={(hex) => {
              setCustomHighlight(hex)
              rememberHighlightColor(hex)
              editor.chain().focus().toggleHighlight({ color: hex }).run()
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
