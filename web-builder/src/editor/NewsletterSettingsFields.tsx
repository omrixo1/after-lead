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
import { APPEARANCE_FIELDS } from '@/lib/appearance'
import { bool, str } from '@/lib/props'
import type { Theme } from '@/types'

import { LayoutSettingsAccordionItem } from './LayoutSettingsAccordion'
import { FieldList } from './SchemaFields'
import { TextStyleControls } from './TextStyleControls'

type NewsletterSettingsFieldsProps = {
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

function ToggleRow({
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  )
}

export function NewsletterSettingsFields({
  values,
  onChange,
  theme,
}: NewsletterSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const title = str(values.title)
  const subtitle = str(values.subtitle)
  const buttonLabel = str(values.buttonLabel)
  const emailPlaceholder = str(values.emailPlaceholder, 'Votre e-mail')
  const layout = str(values.layout, 'inline')
  const style = str(values.style, 'banner')
  const showIcon = bool(values.showIcon, true)
  const showPrivacyNote = bool(values.showPrivacyNote, true)
  const privacyNote = str(values.privacyNote)

  return (
    <Accordion
      type="multiple"
      defaultValue={['content', 'form', 'appearance']}
      className="space-y-1"
    >
      <AccordionItem value="content" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Contenu
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Style</Label>
            <Segmented
              value={style}
              options={[
                { value: 'banner', label: 'Bannière' },
                { value: 'card', label: 'Carte' },
              ]}
              onChange={(v) => patch({ style: v })}
            />
          </div>
          <ToggleRow
            label="Icône e-mail"
            checked={showIcon}
            onCheckedChange={(v) => patch({ showIcon: v })}
          />
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Titre</Label>
            <Input value={title} onChange={(e) => patch({ title: e.target.value })} />
            <TextStyleControls prefix="title" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Description</Label>
            <Textarea
              value={subtitle}
              rows={3}
              onChange={(e) => patch({ subtitle: e.target.value })}
            />
            <TextStyleControls prefix="subtitle" values={values} theme={theme} onChange={onChange} />
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="form" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Formulaire
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Disposition</Label>
            <Segmented
              value={layout}
              options={[
                { value: 'inline', label: 'Côte à côte' },
                { value: 'stacked', label: 'Empilé' },
              ]}
              onChange={(v) => patch({ layout: v })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Placeholder e-mail</Label>
            <Input
              value={emailPlaceholder}
              onChange={(e) => patch({ emailPlaceholder: e.target.value })}
            />
            <TextStyleControls
              prefix="emailPlaceholder"
              values={values}
              theme={theme}
              onChange={onChange}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bouton</Label>
            <Input
              value={buttonLabel}
              onChange={(e) => patch({ buttonLabel: e.target.value })}
            />
            <TextStyleControls
              prefix="buttonLabel"
              values={values}
              theme={theme}
              onChange={onChange}
            />
          </div>
          <ToggleRow
            label="Note confidentialité"
            hint="Petit texte sous le formulaire"
            checked={showPrivacyNote}
            onCheckedChange={(v) => patch({ showPrivacyNote: v })}
          />
          {showPrivacyNote ? (
            <>
              <Textarea
                value={privacyNote}
                rows={2}
                onChange={(e) => patch({ privacyNote: e.target.value })}
              />
              <TextStyleControls
                prefix="privacyNote"
                values={values}
                theme={theme}
                onChange={onChange}
              />
            </>
          ) : null}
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
