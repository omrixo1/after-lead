import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useEditorStore } from '@/store'
import type { Theme, ThemeColors } from '@/types'

import { FontSelect } from './FontSelect'

function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-9 cursor-pointer rounded-lg border border-input bg-transparent p-1"
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono text-xs"
        />
      </div>
    </div>
  )
}

function updateColors(patch: Partial<ThemeColors>) {
  const theme = useEditorStore.getState().theme
  useEditorStore.getState().updateTheme({ colors: { ...theme.colors, ...patch } })
}

export function ThemeSettingsPanel() {
  const theme = useEditorStore((s) => s.theme)
  const updateTheme = useEditorStore((s) => s.updateTheme)

  return (
    <Accordion type="multiple" defaultValue={['colors', 'typography', 'buttons', 'spacing']}>
      <AccordionItem value="colors">
        <AccordionTrigger>Couleurs</AccordionTrigger>
        <AccordionContent>
          <div className="grid gap-3">
            <ColorRow
              label="Primaire"
              value={theme.colors.primary}
              onChange={(v) => updateColors({ primary: v })}
            />
            <ColorRow
              label="Secondaire"
              value={theme.colors.secondary}
              onChange={(v) => updateColors({ secondary: v })}
            />
            <ColorRow
              label="Fond"
              value={theme.colors.background}
              onChange={(v) => updateColors({ background: v })}
            />
            <ColorRow
              label="Surface"
              value={theme.colors.surface}
              onChange={(v) => updateColors({ surface: v })}
            />
            <ColorRow
              label="Texte"
              value={theme.colors.text}
              onChange={(v) => updateColors({ text: v })}
            />
            <ColorRow
              label="Texte atténué"
              value={theme.colors.textMuted}
              onChange={(v) => updateColors({ textMuted: v })}
            />
            <ColorRow
              label="Bordure"
              value={theme.colors.border}
              onChange={(v) => updateColors({ border: v })}
            />
            <ColorRow
              label="Succès"
              value={theme.colors.success}
              onChange={(v) => updateColors({ success: v })}
            />
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="typography">
        <AccordionTrigger>Typographie</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Police titres</Label>
              <FontSelect
                value={theme.fonts.heading}
                onValueChange={(v) =>
                  updateTheme({ fonts: { ...theme.fonts, heading: v } })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Police corps</Label>
              <FontSelect
                value={theme.fonts.body}
                onValueChange={(v) =>
                  updateTheme({ fonts: { ...theme.fonts, body: v } })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Taille de base — {theme.baseFontSize}px
              </Label>
              <input
                type="range"
                min={14}
                max={20}
                step={1}
                value={theme.baseFontSize}
                onChange={(e) =>
                  updateTheme({ baseFontSize: Number(e.target.value) })
                }
                className="w-full accent-primary"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Densité</Label>
              <Select
                value={theme.fontScale}
                onValueChange={(v) =>
                  updateTheme({ fontScale: v as Theme['fontScale'] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="compact">Compact</SelectItem>
                  <SelectItem value="normal">Normal</SelectItem>
                  <SelectItem value="spacious">Aéré</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Échelle titres — ×{theme.headingScale}</Label>
              <Select
                value={String(theme.headingScale)}
                onValueChange={(v) => updateTheme({ headingScale: Number(v) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1.15">Petit (1.15)</SelectItem>
                  <SelectItem value="1.25">Moyen (1.25)</SelectItem>
                  <SelectItem value="1.333">Grand (1.333)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="buttons">
        <AccordionTrigger>Boutons</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Style</Label>
              <Select
                value={theme.buttonStyle}
                onValueChange={(v) =>
                  updateTheme({ buttonStyle: v as Theme['buttonStyle'] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="solid">Plein</SelectItem>
                  <SelectItem value="outline">Contour</SelectItem>
                  <SelectItem value="soft">Doux</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Rayon — {theme.radius}px
              </Label>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={theme.radius}
                onChange={(e) => updateTheme({ radius: Number(e.target.value) })}
                className="w-full accent-primary"
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="spacing">
        <AccordionTrigger>Espacement</AccordionTrigger>
        <AccordionContent>
          <div className="space-y-1.5">
            <Label className="text-xs">Padding des sections</Label>
            <Select
              value={theme.spacing}
              onValueChange={(v) =>
                updateTheme({ spacing: v as Theme['spacing'] })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="tight">Serré</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="roomy">Large</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
