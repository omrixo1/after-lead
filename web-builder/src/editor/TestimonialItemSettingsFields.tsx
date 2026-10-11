import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { APPEARANCE_FIELDS_BAR } from '@/lib/appearance'
import { bool, num, str } from '@/lib/props'
import type { Theme } from '@/types'

import { FieldList } from './SchemaFields'
import { TextStyleControls } from './TextStyleControls'

type TestimonialItemSettingsFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
}

function ToggleRow({
  label,
  checked,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
      <p className="text-sm font-medium">{label}</p>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

export function TestimonialItemSettingsFields({
  values,
  onChange,
  theme,
}: TestimonialItemSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const quote = str(values.quote)
  const author = str(values.author)
  const role = str(values.role)
  const showStars = bool(values.showStars, true)
  const showAvatar = bool(values.showAvatar, true)
  const rating = Math.min(5, Math.max(1, num(values.rating, 5)))

  return (
    <Accordion
      type="multiple"
      defaultValue={['content', 'appearance']}
      className="space-y-1"
    >
      <AccordionItem value="content" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Contenu
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Citation</Label>
            <Textarea
              value={quote}
              rows={4}
              placeholder="Ce que le client a dit…"
              onChange={(e) => patch({ quote: e.target.value })}
            />
            <TextStyleControls prefix="quote" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Auteur</Label>
            <Input
              value={author}
              placeholder="Ex. Sami K."
              onChange={(e) => patch({ author: e.target.value })}
            />
            <TextStyleControls prefix="author" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Ville ou rôle</Label>
            <Input
              value={role}
              placeholder="Ex. Sfax"
              onChange={(e) => patch({ role: e.target.value })}
            />
            <TextStyleControls prefix="role" values={values} theme={theme} onChange={onChange} />
          </div>
          <ToggleRow
            label="Étoiles"
            checked={showStars}
            onCheckedChange={(v) => patch({ showStars: v })}
          />
          {showStars ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Note</Label>
                <span className="text-xs font-medium tabular-nums">{rating}/5</span>
              </div>
              <input
                type="range"
                min={1}
                max={5}
                step={1}
                value={rating}
                onChange={(e) => patch({ rating: Number(e.target.value) })}
                className="w-full accent-primary"
              />
            </div>
          ) : null}
          <ToggleRow
            label="Avatar initiales"
            checked={showAvatar}
            onCheckedChange={(v) => patch({ showAvatar: v })}
          />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="appearance" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Apparence
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <FieldList
            fields={APPEARANCE_FIELDS_BAR}
            values={values}
            theme={theme}
            onChange={onChange}
          />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
