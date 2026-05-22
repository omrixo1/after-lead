import { IDEA_NOTE_COLORS, type IdeaColorOption } from '@/lib/idea-dump-constants'
import { ideaDumpPaletteForTheme, useIsDarkMode } from '@/lib/idea-dump-theme'
import type { IdeaNoteColor } from '@/lib/idea-dump-storage'
import { cn } from '@/lib/utils'

type IdeaDumpColorPickerProps = {
  value: IdeaNoteColor
  onChange: (color: IdeaNoteColor) => void
  /** Afficher l’option « sans couleur » (pastille barrée). */
  includeNone?: boolean
}

const SWATCH_CLASS =
  'size-6 rounded-full border-2 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937]/20'

export function IdeaDumpColorPicker({ value, onChange, includeNone = true }: IdeaDumpColorPickerProps) {
  const isDark = useIsDarkMode()
  const options = includeNone ? IDEA_NOTE_COLORS : IDEA_NOTE_COLORS.filter((c) => c.id !== 'none')

  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((opt) =>
        opt.id === 'none' ? (
          <NoneColorSwatch key="none" selected={value === 'none'} onSelect={() => onChange('none')} />
        ) : (
          <ColorSwatch
            key={opt.id}
            option={ideaDumpPaletteForTheme(opt, isDark)}
            selected={value === opt.id}
            onSelect={() => onChange(opt.id)}
          />
        ),
      )}
    </div>
  )
}

function NoneColorSwatch({ selected, onSelect }: { selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      title="Sans couleur"
      onClick={onSelect}
      className={cn(
        SWATCH_CLASS,
        'relative overflow-hidden border-[#D1D5DB] bg-[#F9FAFB] dark:border-border dark:bg-muted/40',
        selected ? 'border-[#121212] ring-2 ring-[#121212]/20 dark:border-foreground' : '',
      )}
      aria-label="Sans couleur"
      aria-pressed={selected}
    >
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 h-[1.5px] w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-full bg-[#9CA3AF]"
        aria-hidden
      />
    </button>
  )
}

function ColorSwatch({
  option,
  selected,
  onSelect,
}: {
  option: IdeaColorOption
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      title={option.label}
      onClick={onSelect}
      className={cn(
        SWATCH_CLASS,
        selected
          ? 'border-[#121212] ring-2 ring-[#121212]/20 dark:border-foreground dark:ring-foreground/25'
          : 'border-transparent',
      )}
      style={{ backgroundColor: option.iconBg }}
      aria-label={option.label}
      aria-pressed={selected}
    />
  )
}
