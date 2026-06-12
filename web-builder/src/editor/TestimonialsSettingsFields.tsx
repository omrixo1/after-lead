import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { APPEARANCE_FIELDS } from '@/lib/appearance'
import { str } from '@/lib/props'
import type { Theme } from '@/types'

import { LayoutSettingsAccordionItem } from './LayoutSettingsAccordion'
import { FieldList } from './SchemaFields'
import { TextStyleControls } from './TextStyleControls'

type TestimonialsSettingsFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string
  options: { value: string; label: string }[]
  onChange: (v: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
            value === opt.value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

export function TestimonialsSettingsFields({
  values,
  onChange,
  theme,
}: TestimonialsSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const title = str(values.title)
  const subtitle = str(values.subtitle)
  const columns = str(values.columns, '3')
  const showAggregate = values.showAggregate !== false
  const aggregateScore = typeof values.aggregateScore === 'number' ? values.aggregateScore : 4.9
  const reviewCount = str(values.reviewCount, '2 400+')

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
            <Label className="text-xs text-muted-foreground">Titre</Label>
            <Input value={title} onChange={(e) => patch({ title: e.target.value })} />
            <TextStyleControls prefix="title" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Sous-titre</Label>
            <Textarea
              value={subtitle}
              rows={2}
              onChange={(e) => patch({ subtitle: e.target.value })}
            />
            <TextStyleControls prefix="subtitle" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Colonnes</Label>
            <Segmented
              value={columns}
              options={[
                { value: '1', label: '1' },
                { value: '2', label: '2' },
                { value: '3', label: '3' },
              ]}
              onChange={(v) => patch({ columns: v })}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label className="text-xs text-muted-foreground">Note globale</Label>
            <Switch
              checked={showAggregate}
              onCheckedChange={(v) => patch({ showAggregate: v })}
            />
          </div>
          {showAggregate ? (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Score (1–5)</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  step={0.1}
                  value={aggregateScore}
                  onChange={(e) => patch({ aggregateScore: Number(e.target.value) || 4.9 })}
                />
                <TextStyleControls
                  prefix="aggregateScore"
                  values={values}
                  theme={theme}
                  onChange={onChange}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Nombre d&apos;avis</Label>
                <Input
                  value={reviewCount}
                  onChange={(e) => patch({ reviewCount: e.target.value })}
                  placeholder="2 400+"
                />
                <TextStyleControls
                  prefix="reviewCount"
                  values={values}
                  theme={theme}
                  onChange={onChange}
                />
              </div>
            </>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Ajoutez ou modifiez les témoignages depuis la structure à gauche.
          </p>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="appearance" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Apparence
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <FieldList
            fields={APPEARANCE_FIELDS}
            values={values}
            theme={theme}
            onChange={onChange}
          />
        </AccordionContent>
      </AccordionItem>

      <LayoutSettingsAccordionItem
        values={values}
        onChange={onChange}
        theme={theme}
      />
    </Accordion>
  )
}
