import { useEffect } from 'react'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  FONT_OPTIONS,
  fontOptionById,
  preloadAllFonts,
  type FontOption,
} from '@/theme/fonts'

function FontPreviewLabel({ font }: { font: FontOption }) {
  return (
    <span className="block truncate" style={{ fontFamily: font.stack }}>
      {font.name}
      {font.arabic ? ' · عربي' : ''}
    </span>
  )
}

type FontSelectProps = {
  value: string
  onValueChange: (value: string) => void
}

export function FontSelect({ value, onValueChange }: FontSelectProps) {
  const selected = fontOptionById(value)

  useEffect(() => {
    preloadAllFonts()
  }, [])

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger>
        <SelectValue className="sr-only" />
        {selected ? (
          <FontPreviewLabel font={selected} />
        ) : (
          <span className="text-muted-foreground">Choisir…</span>
        )}
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {FONT_OPTIONS.map((font) => (
          <SelectItem key={font.id} value={font.id}>
            <FontPreviewLabel font={font} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
