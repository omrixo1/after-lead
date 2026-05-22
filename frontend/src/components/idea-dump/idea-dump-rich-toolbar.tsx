import type { Editor } from '@tiptap/react'
import {
  ALargeSmall,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CaseSensitive,
  ChevronDown,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Palette,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Type,
  Underline,
  Undo2,
} from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'

import {
  fontSizeInputFromValue,
  formatFontSizeLabel,
  normalizeFontSizeInput,
} from '@/components/idea-dump/idea-dump-font-size'
import { IdeaDumpLinkDialog } from '@/components/idea-dump/idea-dump-link-dialog'
import { IdeaDumpOfficeColorPicker } from '@/components/idea-dump/idea-dump-office-color-picker'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  IDEA_DUMP_FONT_FAMILY_GROUPS,
  ideaDumpFontRadioValue,
  resolveIdeaDumpFontFamilyLabel,
} from '@/lib/idea-dump-constants'
import {
  applyLinkInEditor,
  readLinkDialogValues,
  removeLinkInEditor,
  type IdeaDumpLinkDialogValues,
} from '@/lib/idea-dump-link-utils'
import {
  insertImageFileInEditor,
  insertImageInEditor,
  pickImageFiles,
} from '@/lib/idea-dump-image-insert'
import { cn } from '@/lib/utils'

const BLOCK_STYLES = [
  { label: 'Paragraphe', value: 'p', icon: Pilcrow },
  { label: 'Titre 1', value: 'h1' },
  { label: 'Titre 2', value: 'h2' },
  { label: 'Titre 3', value: 'h3' },
] as const

const FONT_SIZES = [
  { label: 'Automatique', value: '' },
  { label: '12 px', value: '12px' },
  { label: '14 px', value: '14px' },
  { label: '16 px', value: '16px' },
  { label: '18 px', value: '18px' },
  { label: '20 px', value: '20px' },
  { label: '24 px', value: '24px' },
  { label: '32 px', value: '32px' },
]

const ALIGN_OPTIONS = [
  { label: 'Gauche', value: 'left', icon: AlignLeft },
  { label: 'Centre', value: 'center', icon: AlignCenter },
  { label: 'Droite', value: 'right', icon: AlignRight },
  { label: 'Justifié', value: 'justify', icon: AlignJustify },
] as const

type IdeaDumpRichToolbarProps = {
  editor: Editor | null
  onOpenInsertTable?: () => void
  /** Dans le bloc sticky compose : pas de bordure/fond dupliqués. */
  embedded?: boolean
  uploadImage?: (file: File) => Promise<string>
}

function ToolbarDivider() {
  return <span className="mx-1 h-6 w-px shrink-0 bg-[#E8EAED] dark:bg-border" aria-hidden />
}

function ToolbarRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">{children}</div>
  )
}

function ToolbarIconBtn({
  active,
  disabled,
  onClick,
  title,
  children,
}: {
  active?: boolean
  disabled?: boolean
  onClick: () => void
  title: string
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      disabled={disabled}
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn('size-8 shrink-0', active && 'bg-[#E8EAED] dark:bg-muted')}
    >
      {children}
    </Button>
  )
}

function MenuTrigger({
  label,
  icon: Icon,
  active,
  className,
}: {
  label: string
  icon?: React.ComponentType<{ className?: string }>
  active?: boolean
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        'h-8 shrink-0 gap-1.5 px-2.5 text-xs font-medium',
        active && 'border-[#D1D5DB] bg-[#F3F4F6] dark:border-border dark:bg-muted',
        className,
      )}
    >
      {Icon ? <Icon className="size-3.5 shrink-0 opacity-70" /> : null}
      <span className="max-w-[7rem] truncate">{label}</span>
      <ChevronDown className="size-3.5 shrink-0 opacity-50" />
    </Button>
  )
}

function useToolbarRefresh(editor: Editor | null) {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!editor) return
    const refresh = () => setTick((n) => n + 1)
    editor.on('transaction', refresh)
    editor.on('selectionUpdate', refresh)
    return () => {
      editor.off('transaction', refresh)
      editor.off('selectionUpdate', refresh)
    }
  }, [editor])
}

function getBlockValue(editor: Editor): string {
  if (editor.isActive('heading', { level: 1 })) return 'h1'
  if (editor.isActive('heading', { level: 2 })) return 'h2'
  if (editor.isActive('heading', { level: 3 })) return 'h3'
  return 'p'
}

function getBlockLabel(editor: Editor): string {
  return BLOCK_STYLES.find((s) => s.value === getBlockValue(editor))?.label ?? 'Paragraphe'
}

function getAlignValue(editor: Editor): string {
  for (const a of ALIGN_OPTIONS) {
    if (editor.isActive({ textAlign: a.value })) return a.value
  }
  return 'left'
}

export function IdeaDumpRichToolbar({
  editor,
  onOpenInsertTable,
  embedded = false,
  uploadImage,
}: IdeaDumpRichToolbarProps) {
  useToolbarRefresh(editor)
  const [customSizeDraft, setCustomSizeDraft] = useState('')
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkInitial, setLinkInitial] = useState<IdeaDumpLinkDialogValues | null>(null)

  if (!editor) return null

  const currentFont =
    (editor.getAttributes('textStyle').fontFamily as string | undefined) ?? ''
  const currentSize =
    (editor.getAttributes('textStyle').fontSize as string | undefined) ?? ''
  const currentTextColor =
    (editor.getAttributes('textStyle').color as string | undefined) ?? ''
  const currentHighlight =
    (editor.getAttributes('highlight').color as string | undefined) ?? ''

  const fontLabel = resolveIdeaDumpFontFamilyLabel(currentFont)
  const fontRadioValue = ideaDumpFontRadioValue(currentFont)
  const presetSize = FONT_SIZES.find((s) => s.value === currentSize)
  const sizeLabel = presetSize
    ? presetSize.label
    : currentSize
      ? formatFontSizeLabel(currentSize)
      : 'Taille'

  function applyCustomFontSize() {
    const normalized = normalizeFontSizeInput(customSizeDraft)
    if (!normalized) return
    editor!.chain().focus().setFontSize(normalized).run()
    setCustomSizeDraft('')
    setSizeMenuOpen(false)
  }

  function openLinkDialog() {
    if (!editor) return
    setLinkInitial(readLinkDialogValues(editor))
    setLinkOpen(true)
  }

  async function insertImagesFromDevice() {
    const files = await pickImageFiles()
    const opts = uploadImage ? { upload: uploadImage } : undefined
    for (const file of files) {
      try {
        await insertImageFileInEditor(editor!, file, opts)
      } catch {
        /* ignore invalid / oversized */
      }
    }
  }

  function insertImageFromUrl() {
    const url = window.prompt("URL de l'image", 'https://')
    if (!url?.trim()) return
    insertImageInEditor(editor!, url.trim(), undefined, 720)
  }

  return (
    <>
    <div
      className={cn(
        'z-10 shrink-0 px-3 py-2.5 sm:px-6',
        !embedded && 'border-b border-[#E8EAED] bg-white dark:border-border dark:bg-card',
      )}
    >
      <ToolbarRow>
        <ToolbarIconBtn
          title="Annuler"
          disabled={!editor.can().chain().focus().undo().run()}
          onClick={() => editor.chain().focus().undo().run()}
        >
          <Undo2 className="size-4" />
        </ToolbarIconBtn>
        <ToolbarIconBtn
          title="Rétablir"
          disabled={!editor.can().chain().focus().redo().run()}
          onClick={() => editor.chain().focus().redo().run()}
        >
          <Redo2 className="size-4" />
        </ToolbarIconBtn>

        <ToolbarDivider />

        {/* Format */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger label={getBlockLabel(editor)} icon={Type} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[10rem]">
            <DropdownMenuLabel>Style de texte</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={getBlockValue(editor)}
              onValueChange={(v) => {
                if (v === 'p') editor.chain().focus().setParagraph().run()
                else
                  editor
                    .chain()
                    .focus()
                    .toggleHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 })
                    .run()
              }}
            >
              {BLOCK_STYLES.map((s) => (
                <DropdownMenuRadioItem key={s.value} value={s.value}>
                  {s.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Police */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger label={fontLabel} icon={CaseSensitive} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="min-w-[13rem] max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto"
          >
            <DropdownMenuLabel>Police</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={fontRadioValue}
              onValueChange={(v) => {
                if (!v) editor.chain().focus().unsetFontFamily().run()
                else editor.chain().focus().setFontFamily(v).run()
              }}
            >
              {IDEA_DUMP_FONT_FAMILY_GROUPS.map((group, groupIndex) => (
                <Fragment key={group.label}>
                  {groupIndex > 0 ? <DropdownMenuSeparator /> : null}
                  <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label}
                  </DropdownMenuLabel>
                  {group.fonts.map((f) => (
                    <DropdownMenuRadioItem key={`${group.label}-${f.value || 'default'}`} value={f.value}>
                      <span
                        className="block max-w-[11rem] truncate"
                        style={
                          f.value
                            ? { fontFamily: f.value }
                            : {
                                fontFamily:
                                  "'Nunito Variable', ui-sans-serif, system-ui, sans-serif",
                              }
                        }
                      >
                        {f.label}
                      </span>
                    </DropdownMenuRadioItem>
                  ))}
                </Fragment>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Taille */}
        <DropdownMenu
          open={sizeMenuOpen}
          onOpenChange={(open) => {
            setSizeMenuOpen(open)
            if (open) {
              setCustomSizeDraft(
                currentSize && !FONT_SIZES.some((s) => s.value === currentSize)
                  ? fontSizeInputFromValue(currentSize)
                  : '',
              )
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger label={sizeLabel} icon={ALargeSmall} active={!!currentSize} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[11rem]">
            <DropdownMenuLabel>Taille</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={presetSize ? currentSize : ''}
              onValueChange={(v) => {
                if (!v) editor.chain().focus().unsetFontSize().run()
                else editor.chain().focus().setFontSize(v).run()
              }}
            >
              {FONT_SIZES.map((s) => (
                <DropdownMenuRadioItem key={s.value || 'auto'} value={s.value}>
                  {s.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <div
              className="space-y-1.5 px-2 py-2"
              onPointerDown={(e) => e.preventDefault()}
            >
              <span className="text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF] dark:text-muted-foreground">
                Personnalisée
              </span>
              <div className="flex gap-1">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={customSizeDraft}
                  onChange={(e) => setCustomSizeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      applyCustomFontSize()
                    }
                  }}
                  placeholder="ex. 15"
                  className="h-8 flex-1 rounded-md border-[#E8EAED] px-2 text-xs dark:border-border"
                  aria-label="Taille personnalisée"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 px-2 text-xs"
                  disabled={!normalizeFontSizeInput(customSizeDraft)}
                  onClick={applyCustomFontSize}
                >
                  OK
                </Button>
              </div>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <ToolbarDivider />

        <ToolbarIconBtn
          title="Gras"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold className="size-4" />
        </ToolbarIconBtn>
        <ToolbarIconBtn
          title="Italique"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic className="size-4" />
        </ToolbarIconBtn>
        <ToolbarIconBtn
          title="Souligné"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <Underline className="size-4" />
        </ToolbarIconBtn>
        <ToolbarIconBtn
          title="Barré"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough className="size-4" />
        </ToolbarIconBtn>

        <ToolbarDivider />

        {/* Couleurs */}
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger
                label="Couleurs"
                icon={Palette}
                active={Boolean(currentTextColor || currentHighlight)}
              />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-auto border-[#E8EAED] p-3 shadow-lg dark:border-border"
          >
            <IdeaDumpOfficeColorPicker
              editor={editor}
              currentTextColor={currentTextColor}
              currentHighlight={currentHighlight}
            />
          </PopoverContent>
        </Popover>

        {/* Alignement */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger
                label={
                  ALIGN_OPTIONS.find((a) => a.value === getAlignValue(editor))?.label ??
                  'Alignement'
                }
                icon={AlignLeft}
              />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[10rem]">
            <DropdownMenuLabel>Alignement</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={getAlignValue(editor)}
              onValueChange={(v) =>
                editor.chain().focus().setTextAlign(v as 'left' | 'center' | 'right' | 'justify').run()
              }
            >
              {ALIGN_OPTIONS.map((a) => {
                const Icon = a.icon
                return (
                  <DropdownMenuRadioItem key={a.value} value={a.value}>
                    <Icon className="size-3.5" />
                    {a.label}
                  </DropdownMenuRadioItem>
                )
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Insérer */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="outline-none">
              <MenuTrigger label="Insérer" icon={Plus} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-[11rem]">
            <DropdownMenuLabel>Blocs & listes</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => editor.chain().focus().toggleBulletList().run()}>
              <List className="size-3.5" />
              Liste à puces
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => editor.chain().focus().toggleOrderedList().run()}>
              <ListOrdered className="size-3.5" />
              Liste numérotée
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => editor.chain().focus().toggleBlockquote().run()}>
              <Quote className="size-3.5" />
              Citation
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Image</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => void insertImagesFromDevice()}>
              <ImageIcon className="size-3.5" />
              Importer une image…
            </DropdownMenuItem>
            <DropdownMenuItem onClick={insertImageFromUrl}>
              <ImageIcon className="size-3.5" />
              Image depuis une URL
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                openLinkDialog()
              }}
            >
              <Link2 className="size-3.5" />
              Lien
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
            >
              <Minus className="size-3.5" />
              Ligne horizontale
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Tableau</DropdownMenuLabel>
            <DropdownMenuItem
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
            >
              <Table2 className="size-3.5" />
              Insérer un tableau
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() =>
                editor.chain().focus().insertTable({ rows: 4, cols: 4, withHeaderRow: true }).run()
              }
            >
              <Table2 className="size-3.5" />
              Tableau 4 × 4
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault()
                onOpenInsertTable?.()
              }}
            >
              <Table2 className="size-3.5" />
              Tableau personnalisé…
            </DropdownMenuItem>
            {editor.isActive('table') ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Modifier le tableau</DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().addRowBefore().run()}
                >
                  Ligne au-dessus
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                >
                  Ligne en-dessous
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().addColumnBefore().run()}
                >
                  Colonne à gauche
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                >
                  Colonne à droite
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().deleteRow().run()}
                >
                  Supprimer la ligne
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().deleteColumn().run()}
                >
                  Supprimer la colonne
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                >
                  Supprimer le tableau
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>

      </ToolbarRow>
    </div>
      <IdeaDumpLinkDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        initial={linkInitial}
        onApply={(values) => applyLinkInEditor(editor, values)}
        onRemove={() => removeLinkInEditor(editor)}
      />
    </>
  )
}
