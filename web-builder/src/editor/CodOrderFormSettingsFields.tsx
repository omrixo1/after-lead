import { useEffect, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, Trash2 } from 'lucide-react'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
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
import { Textarea } from '@/components/ui/textarea'
import { APPEARANCE_FIELDS } from '@/lib/appearance'
import { str } from '@/lib/props'
import { DEFAULT_PRODUCT_QUERY } from '@/products/defaults'
import { ProductPicker } from '@/products/ProductPicker'
import { parseProductQuery } from '@/products/parseProductQuery'
import { productQuerySummary } from '@/products/productQuerySummary'
import type { ProductQuery } from '@/products/types'
import {
  availableCodFormFields,
  codFormFieldById,
  parseCodFormFields,
  type CodFormFieldId,
} from '@/orders/formFields'
import type { Theme } from '@/types'

import { cn } from '@/lib/utils'

import { LayoutSettingsAccordionItem } from './LayoutSettingsAccordion'
import { FieldList } from './SchemaFields'
import { TextStyleControls } from './TextStyleControls'

function SortableFormFieldRow({
  id,
  label,
  hint,
  onRemove,
}: {
  id: CodFormFieldId
  label: string
  hint: string
  onRemove: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'flex items-center gap-1 rounded-lg border bg-muted/30 px-2 py-1.5',
        isDragging && 'opacity-60',
      )}
    >
      <button
        type="button"
        className="flex size-8 shrink-0 cursor-grab items-center justify-center text-muted-foreground active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{label}</p>
        <p className="truncate text-[11px] text-muted-foreground">{hint}</p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-8 shrink-0 text-destructive"
        onClick={onRemove}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  )
}

function fieldTypeHint(inputType: string): string {
  if (inputType === 'textarea') return 'Zone de texte'
  if (inputType === 'select') return 'Liste déroulante'
  return 'Champ court'
}

type CodOrderFormSettingsFieldsProps = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
}

export function CodOrderFormSettingsFields({
  values,
  onChange,
  theme,
}: CodOrderFormSettingsFieldsProps) {
  const patch = (partial: Record<string, unknown>) => onChange({ ...values, ...partial })

  const title = str(values.title)
  const subtitle = str(values.subtitle)
  const cta = str(values.cta)
  const note = str(values.note)
  const formFields = parseCodFormFields(values.formFields)
  const productQuery = parseProductQuery(values.productQuery ?? DEFAULT_PRODUCT_QUERY)
  const addable = availableCodFormFields(formFields)
  const [pickId, setPickId] = useState('')
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [productSummary, setProductSummary] = useState('Chargement…')

  useEffect(() => {
    let cancelled = false
    void productQuerySummary(productQuery).then((text) => {
      if (!cancelled) setProductSummary(text)
    })
    return () => {
      cancelled = true
    }
  }, [
    productQuery.source,
    productQuery.collectionId,
    productQuery.limit,
    productQuery.includeSubcollections,
    productQuery.productIds?.join(','),
  ])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const handleFieldDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const from = formFields.indexOf(active.id as CodFormFieldId)
    const to = formFields.indexOf(over.id as CodFormFieldId)
    if (from < 0 || to < 0) return
    patch({ formFields: arrayMove(formFields, from, to) })
  }

  const removeField = (index: number) => {
    patch({ formFields: formFields.filter((_, i) => i !== index) })
  }

  const addField = (id: CodFormFieldId) => {
    patch({ formFields: [...formFields, id] })
  }

  return (
    <Accordion
      type="multiple"
      defaultValue={['content', 'product', 'form-labels', 'fields', 'appearance']}
      className="space-y-1"
    >
      <AccordionItem value="content" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Contenu
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Titre</Label>
            <Input
              value={title}
              onChange={(e) => patch({ title: e.target.value })}
            />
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
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Bouton</Label>
            <Input value={cta} onChange={(e) => patch({ cta: e.target.value })} />
            <TextStyleControls prefix="cta" values={values} theme={theme} onChange={onChange} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Note paiement</Label>
            <Textarea
              value={note}
              rows={3}
              onChange={(e) => patch({ note: e.target.value })}
            />
            <TextStyleControls prefix="note" values={values} theme={theme} onChange={onChange} />
          </div>
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="product" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Produit commandé
        </AccordionTrigger>
        <AccordionContent className="space-y-3 pb-4">
          <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            {productSummary}
          </p>
          <p className="text-[11px] text-muted-foreground">
            Prix et stock lus depuis l&apos;API publique à la commande — jamais depuis le client.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setProductPickerOpen(true)}
          >
            Choisir le produit
          </Button>
          <ProductPicker
            open={productPickerOpen}
            onOpenChange={setProductPickerOpen}
            value={productQuery}
            onChange={(next: ProductQuery) => patch({ productQuery: next })}
          />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="form-labels" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Libellés du formulaire
        </AccordionTrigger>
        <AccordionContent className="space-y-3 pb-4">
          <p className="text-[11px] text-muted-foreground">
            Style commun aux libellés des champs (nom, téléphone, adresse…).
          </p>
          <TextStyleControls prefix="formLabel" values={values} theme={theme} onChange={onChange} />
        </AccordionContent>
      </AccordionItem>

      <AccordionItem value="fields" className="border rounded-lg px-3">
        <AccordionTrigger className="py-3 text-sm hover:no-underline">
          Champs du formulaire
        </AccordionTrigger>
        <AccordionContent className="space-y-4 pb-4">
          {formFields.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
              Aucun champ — ajoutez au moins un champ de contact
            </p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleFieldDragEnd}
            >
              <SortableContext
                items={formFields}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-2">
                  {formFields.map((id, index) => {
                    const def = codFormFieldById(id)
                    return (
                      <SortableFormFieldRow
                        key={id}
                        id={id}
                        label={def.label}
                        hint={fieldTypeHint(def.inputType)}
                        onRemove={() => removeField(index)}
                      />
                    )
                  })}
                </div>
              </SortableContext>
            </DndContext>
          )}

          {addable.length > 0 ? (
            <Select
              value={pickId}
              onValueChange={(v) => {
                addField(v as CodFormFieldId)
                setPickId('')
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Ajouter un champ…" />
              </SelectTrigger>
              <SelectContent>
                {addable.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-center text-xs text-muted-foreground">
              Tous les champs prédéfinis sont ajoutés
            </p>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full"
            disabled={addable.length === 0}
            onClick={() => {
              const first = addable[0]
              if (first) addField(first.id)
            }}
          >
            <Plus className="size-4" />
            Ajouter un champ
          </Button>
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
