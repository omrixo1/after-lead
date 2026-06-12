import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { APPEARANCE_FIELDS_BAR } from '@/lib/appearance'
import { CART_ICON_OPTIONS, parseCartIcon } from '@/lib/header-icons'
import { bool, num, str } from '@/lib/props'
import type { Theme } from '@/types'

import { LayoutSettingsAccordionItem } from './LayoutSettingsAccordion'
import { FieldList } from './SchemaFields'
import { HeaderNavLinkFields } from './HeaderNavLinkFields'
import { IconPicker } from './IconPicker'
import { ImageFieldControl } from './ImageFieldControl'
import { TextStyleControls } from './TextStyleControls'

type HeaderSettingsFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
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

export function HeaderSettingsFields({ values, onChange, theme }: HeaderSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const logoUrl = str(values.logoUrl)
  const logoHeight = num(values.logoHeight, 36)
  const showName = bool(values.showName ?? values.showStoreName, true)
  const storeName = str(values.storeName)
  const layout = str(values.layout, 'logo-left-nav-right')
  const density = str(values.density, 'normal')
  const sticky = bool(values.sticky, true)
  const showCart = bool(values.showCart, false)
  const cartIcon = parseCartIcon(values.cartIcon)
  return (
    <Accordion
      type="multiple"
      defaultValue={['brand', 'navigation', 'behavior', 'appearance']}
      className="space-y-1"
    >
      <AccordionItem value="brand" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Identité
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Logo</Label>
            <ImageFieldControl
              field={{
                type: 'image',
                key: 'logoUrl',
                label: 'Logo',
                accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
              }}
              value={logoUrl}
              onValueChange={(v) => patch({ logoUrl: str(v) })}
            />
          </div>
          {logoUrl ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Taille du logo</Label>
                <span className="text-xs font-medium tabular-nums">{logoHeight}px</span>
              </div>
              <input
                type="range"
                min={24}
                max={56}
                step={1}
                value={logoHeight}
                onChange={(e) => patch({ logoHeight: Number(e.target.value) })}
                className="w-full accent-primary"
              />
            </div>
          ) : null}
          <ToggleRow
            label="Nom de la boutique"
            hint="Afficher le texte à côté du logo"
            checked={showName}
            onCheckedChange={(v) => patch({ showName: v })}
          />
          {showName ? (
            <>
              <Input
                value={storeName}
                placeholder="Ma Boutique Tunisienne"
                onChange={(e) => patch({ storeName: e.target.value })}
              />
              <TextStyleControls
                prefix="storeName"
                values={values}
                theme={theme}
                onChange={onChange}
              />
            </>
          ) : null}
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="navigation" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Menu
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Disposition</Label>
            <Segmented
              value={layout}
              options={[
                { value: 'logo-left', label: 'Gauche' },
                { value: 'logo-center', label: 'Centré' },
                { value: 'logo-left-nav-right', label: 'Classique' },
              ]}
              onChange={(v) => patch({ layout: v })}
            />
          </div>

          <HeaderNavLinkFields values={values} onChange={onChange} />
          <TextStyleControls
            prefix="navLabel"
            values={values}
            theme={theme}
            onChange={onChange}
          />

          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Panier</p>
                <p className="text-xs text-muted-foreground">
                  {showCart ? 'Choisissez une icône' : 'Afficher à droite du menu'}
                </p>
              </div>
              <Switch
                checked={showCart}
                onCheckedChange={(v) => patch({ showCart: v })}
              />
            </div>
            {showCart ? (
              <div className="mt-3 border-t border-border/50 pt-3">
                <IconPicker
                  value={cartIcon}
                  options={CART_ICON_OPTIONS}
                  columns={5}
                  onChange={(v) => patch({ cartIcon: v })}
                />
              </div>
            ) : null}
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="behavior" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Comportement
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <ToggleRow
            label="En-tête fixe"
            hint="Reste visible en haut lors du défilement"
            checked={sticky}
            onCheckedChange={(v) => patch({ sticky: v })}
          />
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Hauteur de la barre</Label>
            <Segmented
              value={density}
              options={[
                { value: 'compact', label: 'Serré' },
                { value: 'normal', label: 'Normal' },
                { value: 'comfortable', label: 'Large' },
              ]}
              onChange={(v) => patch({ density: v })}
            />
          </div>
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

      <LayoutSettingsAccordionItem
        values={values}
        onChange={onChange}
        theme={theme}
      />
    </Accordion>
  )
}
