import { RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { str } from '@/lib/props'
import {
  TEXT_SIZE_OPTIONS,
  TEXT_WEIGHT_OPTIONS,
  textStyleColorKey,
  textStyleSizeKey,
  textStyleWeightKey,
} from '@/lib/text-style'
import { isThemeToken, resolveColor, THEME_COLOR_PRESETS } from '@/theme/resolve'
import type { Theme } from '@/types'

type TextStyleControlsProps = {
  prefix: string
  values: Record<string, unknown>
  theme: Theme
  onChange: (values: Record<string, unknown>) => void
}

export function TextStyleControls({
  prefix,
  values,
  theme,
  onChange,
}: TextStyleControlsProps) {
  const colorKey = textStyleColorKey(prefix)
  const sizeKey = textStyleSizeKey(prefix)
  const weightKey = textStyleWeightKey(prefix)

  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const colorValue = str(values[colorKey])
  const inheritedColor = !colorValue || isThemeToken(colorValue)
  const displayHex = inheritedColor
    ? resolveColor(colorValue || 'theme:text', theme, 'theme:text')
    : str(colorValue)

  const hasCustom =
    Boolean(colorValue) || Boolean(str(values[sizeKey])) || Boolean(str(values[weightKey]))

  return (
    <div className="space-y-2 rounded-md border border-border/50 bg-muted/15 px-2 py-2">
      <p className="text-[10px] font-medium text-muted-foreground">Style du texte</p>
      <div className="space-y-1">
        <Label className="text-[10px] text-muted-foreground">Couleur</Label>
        <Select
          value={colorValue ? (inheritedColor ? colorValue : '__custom__') : '__inherit__'}
          onValueChange={(v) => {
            if (v === '__inherit__') patch({ [colorKey]: '' })
            else if (v === '__custom__') patch({ [colorKey]: '#1a1a1a' })
            else patch({ [colorKey]: v })
          }}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Hériter" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__inherit__">Hériter</SelectItem>
            {THEME_COLOR_PRESETS.map((p) => (
              <SelectItem key={p.value} value={p.value}>
                {p.label}
              </SelectItem>
            ))}
            <SelectItem value="__custom__">Personnalisée</SelectItem>
          </SelectContent>
        </Select>
        {colorValue && !inheritedColor ? (
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={displayHex.startsWith('#') ? displayHex : '#1a1a1a'}
              onChange={(e) => patch({ [colorKey]: e.target.value })}
              className="size-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
            />
            <Input
              value={colorValue}
              onChange={(e) => patch({ [colorKey]: e.target.value })}
              className="h-8 font-mono text-xs"
            />
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Taille</Label>
          <Select
            value={str(values[sizeKey]) || '__inherit__'}
            onValueChange={(v) => patch({ [sizeKey]: v === '__inherit__' ? '' : v })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TEXT_SIZE_OPTIONS.map((opt) => (
                <SelectItem
                  key={opt.value || '__inherit__'}
                  value={opt.value || '__inherit__'}
                >
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">Graisse</Label>
          <Select
            value={str(values[weightKey]) || '__inherit__'}
            onValueChange={(v) => patch({ [weightKey]: v === '__inherit__' ? '' : v })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TEXT_WEIGHT_OPTIONS.map((opt) => (
                <SelectItem
                  key={opt.value || '__inherit__'}
                  value={opt.value || '__inherit__'}
                >
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {hasCustom ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 w-full text-[10px]"
          onClick={() => patch({ [colorKey]: '', [sizeKey]: '', [weightKey]: '' })}
        >
          <RotateCcw className="size-3" />
          Réinitialiser le style
        </Button>
      ) : null}
    </div>
  )
}
