import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { IMAGE_LAYOUT_FIELDS, LAYOUT_FIELDS } from '@/lib/layout'
import type { Theme } from '@/types'

import { FieldList } from './SchemaFields'

type Props = {
  values: Record<string, unknown>
  onChange: (values: Record<string, unknown>) => void
  theme: Theme
  imageLayout?: boolean
}

export function LayoutSettingsAccordionItem({
  values,
  onChange,
  theme,
  imageLayout = false,
}: Props) {
  const fields = imageLayout
    ? [...LAYOUT_FIELDS, ...IMAGE_LAYOUT_FIELDS]
    : LAYOUT_FIELDS

  return (
    <AccordionItem value="layout" className="rounded-lg border px-3">
      <AccordionTrigger className="py-3 text-sm hover:no-underline">
        Mise en page
      </AccordionTrigger>
      <AccordionContent className="pb-4">
        <FieldList
          fields={fields}
          values={values}
          theme={theme}
          onChange={onChange}
        />
      </AccordionContent>
    </AccordionItem>
  )
}
