import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { APPEARANCE_FIELDS_BAR } from '@/lib/appearance'
import { str } from '@/lib/props'
import type { Theme } from '@/types'

import { FieldList, ImageFieldControl } from './SchemaFields'
import { TextStyleControls } from './TextStyleControls'

type SlideSettingsFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
}

export function SlideSettingsFields({ values, onChange, theme }: SlideSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  return (
    <Accordion
      type="multiple"
      defaultValue={['content', 'appearance']}
      className="space-y-1"
    >
      <AccordionItem value="content" className="rounded-lg border px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Contenu
        </AccordionTrigger>
        <AccordionContent className="space-y-3 pb-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Accroche</Label>
            <Input
              value={str(values.eyebrow)}
              placeholder="Livraison en Tunisie"
              onChange={(e) => patch({ eyebrow: e.target.value })}
            />
            <TextStyleControls prefix="eyebrow" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Titre</Label>
            <Input
              value={str(values.heading)}
              onChange={(e) => patch({ heading: e.target.value })}
            />
            <TextStyleControls prefix="heading" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Sous-titre</Label>
            <Textarea
              value={str(values.sub)}
              rows={2}
              onChange={(e) => patch({ sub: e.target.value })}
            />
            <TextStyleControls prefix="sub" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bouton</Label>
            <Input
              value={str(values.ctaLabel)}
              onChange={(e) => patch({ ctaLabel: e.target.value })}
            />
            <TextStyleControls prefix="ctaLabel" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Image de fond</Label>
            <ImageFieldControl
              field={{
                key: 'backgroundImage',
                label: 'Image de fond',
                type: 'image',
              }}
              value={values.backgroundImage}
              onValueChange={(v) => patch({ backgroundImage: v })}
            />
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="appearance" className="rounded-lg border px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Apparence
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <p className="mb-3 text-xs text-muted-foreground">
            La bannière occupe toujours toute la largeur du canvas.
          </p>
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
