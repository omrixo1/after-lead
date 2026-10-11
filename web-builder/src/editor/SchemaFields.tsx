import { useEffect, useMemo, useState } from 'react'
import { Plus, RotateCcw, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { bool, list, num, str } from '@/lib/props'
import { cn } from '@/lib/utils'
import { parseProductQuery } from '@/products/parseProductQuery'
import { ProductPicker } from '@/products/ProductPicker'
import { productQuerySummary } from '@/products/productQuerySummary'
import type { ProductQuery } from '@/products/types'
import { isThemeToken, resolveColor, THEME_COLOR_PRESETS } from '@/theme/resolve'
import type { FieldSchema, Theme } from '@/types'

import { groupContentFields } from '@/lib/inspector-field-groups'
import { inspectorPanelForField } from '@/lib/inspector-field-focus'
import { isStyleableTextField, textStylePrefix } from '@/lib/text-style'

import { FontSelect } from './FontSelect'
import { TextStyleControls } from './TextStyleControls'
import { ImageFieldControl } from './ImageFieldControl'
import { InspectorAccordion } from './InspectorAccordion'

export { ImageFieldControl } from './ImageFieldControl'

function ProductSourceControl({
  value,
  onValueChange,
}: {
  value: unknown
  onValueChange: (value: ProductQuery) => void
}) {
  const query = parseProductQuery(value)
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState('Chargement…')

  useEffect(() => {
    let cancelled = false
    void productQuerySummary(query).then((text) => {
      if (!cancelled) setSummary(text)
    })
    return () => {
      cancelled = true
    }
  }, [
    query.source,
    query.collectionId,
    query.limit,
    query.includeSubcollections,
    query.productIds?.join(','),
  ])

  return (
    <div className="space-y-2">
      <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        {summary}
      </p>
      <p className="text-[11px] text-muted-foreground">
        Aperçu avec données de démo. Le catalogue réel viendra du dashboard After Lead.
      </p>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Modifier
      </Button>
      <ProductPicker
        open={open}
        onOpenChange={setOpen}
        value={query}
        onChange={onValueChange}
      />
    </div>
  )
}

type SchemaFieldsProps = {
  fields: FieldSchema[]
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
  focusFieldKey?: string | null
  focusListIndex?: number | null
}

function ThemeColorControl({
  field,
  value,
  theme,
  onValueChange,
}: {
  field: FieldSchema
  value: unknown
  theme: Theme
  onValueChange: (value: unknown) => void
}) {
  const defaultToken = field.defaultToken ?? 'theme:primary'
  const current = value == null || value === '' ? defaultToken : value
  const inherited = isThemeToken(current)
  const displayHex = inherited
    ? resolveColor(current, theme, defaultToken)
    : str(current)

  return (
    <div className="space-y-2">
      <Select
        value={inherited ? str(current) : '__custom__'}
        onValueChange={(v) => {
          if (v === '__custom__') onValueChange('#fc5a31')
          else onValueChange(v)
        }}
      >
        <SelectTrigger className={inherited ? 'text-muted-foreground' : undefined}>
          <SelectValue placeholder="Hériter du thème" />
        </SelectTrigger>
        <SelectContent>
          {THEME_COLOR_PRESETS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label} (thème)
            </SelectItem>
          ))}
          <SelectItem value="__custom__">Couleur personnalisée</SelectItem>
        </SelectContent>
      </Select>
      {!inherited ? (
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={displayHex.startsWith('#') ? displayHex : '#fc5a31'}
            onChange={(e) => onValueChange(e.target.value)}
            className="size-9 cursor-pointer rounded-lg border border-input bg-transparent p-1"
          />
          <Input
            value={str(current)}
            onChange={(e) => onValueChange(e.target.value)}
            className="font-mono text-xs"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span
            className="size-6 rounded border border-border"
            style={{ backgroundColor: displayHex }}
          />
          Hérité — {displayHex}
        </div>
      )}
      {!inherited || str(current) !== defaultToken ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => onValueChange(defaultToken)}
        >
          <RotateCcw className="size-3" />
          Réinitialiser au thème
        </Button>
      ) : null}
    </div>
  )
}

function FieldControl({
  field,
  value,
  values,
  theme,
  onValueChange,
  onValuesChange,
  focusFieldKey,
  focusListIndex,
}: {
  field: FieldSchema
  value: unknown
  values?: Record<string, unknown>
  theme: Theme
  onValueChange: (value: unknown) => void
  onValuesChange?: (values: Record<string, unknown>) => void
  focusFieldKey?: string | null
  focusListIndex?: number | null
}) {
  switch (field.type) {
    case 'text':
      return (
        <Input
          className="h-8 text-sm"
          value={str(value)}
          placeholder={field.placeholder}
          onChange={(e) => onValueChange(e.target.value)}
        />
      )
    case 'textarea':
      return (
        <Textarea
          className="min-h-[72px] resize-y text-sm"
          value={str(value)}
          placeholder={field.placeholder}
          onChange={(e) => onValueChange(e.target.value)}
        />
      )
    case 'number':
      return (
        <Input
          className="h-8 text-sm"
          type="number"
          value={num(value)}
          onChange={(e) => onValueChange(Number(e.target.value))}
        />
      )
    case 'color':
      if (field.themeToken) {
        return (
          <ThemeColorControl
            field={field}
            value={value}
            theme={theme}
            onValueChange={onValueChange}
          />
        )
      }
      return (
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={str(value, '#fc5a31')}
            onChange={(e) => onValueChange(e.target.value)}
            className="size-9 cursor-pointer rounded-lg border border-input bg-transparent p-1"
          />
          <Input
            value={str(value)}
            onChange={(e) => onValueChange(e.target.value)}
            className="font-mono text-xs"
          />
        </div>
      )
    case 'font':
      return <FontSelect value={str(value)} onValueChange={onValueChange} />
    case 'slider': {
      const min = field.min ?? 0
      const max = field.max ?? 100
      const step = field.step ?? 1
      const n = num(value, min)
      return (
        <div className="space-y-1">
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={n}
            onChange={(e) => onValueChange(Number(e.target.value))}
            className="w-full accent-primary"
          />
          <p className="text-xs text-muted-foreground">
            {n}
            {field.unit ?? ''}
          </p>
        </div>
      )
    }
    case 'spacing':
      return (
        <Select
          value={str(value, field.defaultToken ?? 'theme:spacing')}
          onValueChange={onValueChange}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="theme:spacing">Hériter du thème</SelectItem>
            <SelectItem value="tight">Serré</SelectItem>
            <SelectItem value="normal">Normal</SelectItem>
            <SelectItem value="roomy">Large</SelectItem>
          </SelectContent>
        </Select>
      )
    case 'align':
      return (
        <Select
          value={str(value, field.defaultToken ?? 'theme:inherit')}
          onValueChange={onValueChange}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="theme:inherit">Hériter</SelectItem>
            <SelectItem value="left">Gauche</SelectItem>
            <SelectItem value="center">Centre</SelectItem>
            <SelectItem value="right">Droite</SelectItem>
          </SelectContent>
        </Select>
      )
    case 'image':
      return (
        <ImageFieldControl field={field} value={value} onValueChange={onValueChange} />
      )
    case 'toggle':
      return (
        <Switch checked={bool(value)} onCheckedChange={(checked) => onValueChange(checked)} />
      )
    case 'select':
      return (
        <Select value={str(value)} onValueChange={onValueChange}>
          <SelectTrigger className="h-8 w-full text-sm">
            <SelectValue placeholder="Choisir…" />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    case 'productSource':
      return (
        <ProductSourceControl value={value} onValueChange={onValueChange} />
      )
    case 'list': {
      const items = list(value)
      const subfields = field.subfields ?? []
      const styleableSubs = subfields.filter(isStyleableTextField)
      return (
        <div className="space-y-3">
          {values && onValuesChange && styleableSubs.length > 0 ? (
            <div className="space-y-2">
              {styleableSubs.map((sub) => (
                <div key={`${field.key}-${sub.key}-style`}>
                  <p className="mb-1 text-[10px] font-medium text-muted-foreground">
                    Style — {sub.label}
                  </p>
                  <TextStyleControls
                    prefix={textStylePrefix(sub.key, field.key)}
                    values={values}
                    theme={theme}
                    onChange={onValuesChange}
                  />
                </div>
              ))}
            </div>
          ) : null}
          {items.map((item, index) => (
            <Card
              key={`${field.key}-${index}`}
              id={`inspector-field-${field.key}-${index}`}
              className={cn(
                'gap-1 border-border/70 py-1.5 shadow-none',
                focusFieldKey === field.key &&
                  focusListIndex === index &&
                  'ring-1 ring-[var(--editor-tree-accent)]/40 bg-[var(--editor-tree-accent)]/5',
              )}
            >
              <CardHeader className="flex-row items-center justify-between space-y-0 px-3 pb-1 pt-2">
                <CardTitle className="text-[11px] font-medium">
                  {field.itemLabel ?? 'Élément'} {index + 1}
                </CardTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-destructive"
                  onClick={() => onValueChange(items.filter((_, i) => i !== index))}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-2 px-3 pb-2">
                {subfields.map((sub) => (
                  <div key={sub.key} className="space-y-1">
                    <Label className="text-xs">{sub.label}</Label>
                    <FieldControl
                      field={sub}
                      value={item[sub.key]}
                      theme={theme}
                      onValueChange={(v) => {
                        const next = items.map((row, i) =>
                          i === index ? { ...row, [sub.key]: v } : row,
                        )
                        onValueChange(next)
                      }}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              const blank = Object.fromEntries(subfields.map((s) => [s.key, '']))
              onValueChange([...items, blank])
            }}
          >
            <Plus className="size-4" />
            Ajouter {field.itemLabel?.toLowerCase() ?? 'élément'}
          </Button>
        </div>
      )
    }
    default:
      return null
  }
}

export function FieldList({
  fields,
  values,
  theme,
  onChange,
  focusFieldKey,
  focusListIndex,
}: {
  fields: FieldSchema[]
  values: Record<string, unknown>
  theme: Theme
  onChange: (values: Record<string, unknown>) => void
  focusFieldKey?: string | null
  focusListIndex?: number | null
}) {
  if (fields.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">Aucun paramètre pour cet élément.</p>
    )
  }

  return (
    <div className="space-y-2.5">
      {fields.map((field) =>
        field.type === 'toggle' ? (
          <div
            key={field.key}
            className="flex items-center justify-between gap-3 rounded-md border border-border/60 bg-background px-2.5 py-2"
          >
            <Label htmlFor={field.key} className="cursor-pointer text-xs font-medium">
              {field.label}
            </Label>
            <FieldControl
              field={field}
              value={values[field.key]}
              theme={theme}
              onValueChange={(v) => onChange({ ...values, [field.key]: v })}
            />
          </div>
        ) : (
          <div
            key={field.key}
            id={
              field.type === 'list' && focusListIndex != null
                ? undefined
                : `inspector-field-${field.key}`
            }
            data-inspector-field={field.key}
            className={cn(
              'space-y-1 rounded-md transition-colors',
              focusFieldKey === field.key &&
                (focusListIndex == null || field.type === 'list') &&
                'bg-[var(--editor-tree-accent)]/8 ring-1 ring-[var(--editor-tree-accent)]/35 px-2 py-1.5 -mx-2',
            )}
          >
            <Label htmlFor={field.key} className="text-[11px] font-medium text-muted-foreground">
              {field.label}
            </Label>
            <FieldControl
              field={field}
              value={values[field.key]}
              values={values}
              theme={theme}
              onValueChange={(v) => onChange({ ...values, [field.key]: v })}
              onValuesChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
            {isStyleableTextField(field) ? (
              <TextStyleControls
                prefix={field.key}
                values={values}
                theme={theme}
                onChange={onChange}
              />
            ) : null}
          </div>
        ),
      )}
    </div>
  )
}

export function SchemaFields({
  fields,
  values,
  onChange,
  theme,
  focusFieldKey,
  focusListIndex,
}: SchemaFieldsProps) {
  const contentFields = fields.filter(
    (f) => f.group !== 'appearance' && f.group !== 'layout',
  )
  const appearanceFields = fields.filter((f) => f.group === 'appearance')
  const layoutFields = fields.filter((f) => f.group === 'layout')
  const grouped = groupContentFields(contentFields)

  const defaultOpenPanels = useMemo(() => {
    const panels = ['content', 'lists', 'cta', 'media']
    if (appearanceFields.length > 0) panels.push('appearance')
    if (layoutFields.length > 0) panels.push('layout')
    return panels
  }, [appearanceFields.length, layoutFields.length])

  const [openPanels, setOpenPanels] = useState<string[]>(defaultOpenPanels)

  useEffect(() => {
    if (!focusFieldKey) return
    const panel = inspectorPanelForField(focusFieldKey, contentFields)
    setOpenPanels((prev) => (prev.includes(panel) ? prev : [...prev, panel]))

    const scrollTarget =
      focusListIndex != null
        ? document.getElementById(`inspector-field-${focusFieldKey}-${focusListIndex}`)
        : document.getElementById(`inspector-field-${focusFieldKey}`)

    scrollTarget?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [focusFieldKey, focusListIndex, contentFields])

  if (contentFields.length === 0 && appearanceFields.length === 0 && layoutFields.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Aucun paramètre pour cet élément.
      </p>
    )
  }

  const useGroupedContent =
    [grouped.main, grouped.lists, grouped.cta, grouped.media].filter((g) => g.length > 0).length >
    1

  const contentSections = useGroupedContent
    ? [
        {
          id: 'content',
          title: 'Texte',
          children: (
            <FieldList
              fields={grouped.main}
              values={values}
              theme={theme}
              onChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
          ),
          hidden: grouped.main.length === 0,
        },
        {
          id: 'lists',
          title: 'Liste',
          children: (
            <FieldList
              fields={grouped.lists}
              values={values}
              theme={theme}
              onChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
          ),
          hidden: grouped.lists.length === 0,
        },
        {
          id: 'cta',
          title: 'Bouton',
          children: (
            <FieldList
              fields={grouped.cta}
              values={values}
              theme={theme}
              onChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
          ),
          hidden: grouped.cta.length === 0,
        },
        {
          id: 'media',
          title: 'Image',
          children: (
            <FieldList
              fields={grouped.media}
              values={values}
              theme={theme}
              onChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
          ),
          hidden: grouped.media.length === 0,
        },
      ]
    : [
        {
          id: 'content',
          title: 'Contenu',
          children: (
            <FieldList
              fields={contentFields}
              values={values}
              theme={theme}
              onChange={onChange}
              focusFieldKey={focusFieldKey}
              focusListIndex={focusListIndex}
            />
          ),
        },
      ]

  const allSections = [
    ...contentSections,
    {
      id: 'appearance',
      title: 'Apparence',
      children: (
        <FieldList
          fields={appearanceFields}
          values={values}
          theme={theme}
          onChange={onChange}
          focusFieldKey={focusFieldKey}
          focusListIndex={focusListIndex}
        />
      ),
      hidden: appearanceFields.length === 0,
    },
    {
      id: 'layout',
      title: 'Mise en page',
      children: (
        <FieldList
          fields={layoutFields}
          values={values}
          theme={theme}
          onChange={onChange}
          focusFieldKey={focusFieldKey}
          focusListIndex={focusListIndex}
        />
      ),
      hidden: layoutFields.length === 0,
    },
  ]

  return (
    <div className="space-y-2">
      <InspectorAccordion
        openValues={openPanels}
        onOpenChange={setOpenPanels}
        sections={allSections}
      />
    </div>
  )
}
