import { useCallback, useState } from 'react'

import { useEditorStore } from '@/store'
import type { SectionType } from '@/registry'
import type { SectionVariant } from '@/types/section-variant'
import { isSectionVariantType } from '@/types/section-variant'

export function useSectionAddFlow() {
  const addSection = useEditorStore((s) => s.addSection)
  const insertSectionFromVariant = useEditorStore((s) => s.insertSectionFromVariant)

  const [insertTemplateIndex, setInsertTemplateIndex] = useState<number | undefined>()
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [gallerySectionType, setGallerySectionType] = useState<SectionType | null>(null)

  const handlePickSectionType = useCallback(
    (type: SectionType, templateIndex?: number) => {
      if (isSectionVariantType(type)) return
      addSection(type, templateIndex)
    },
    [addSection],
  )

  const handlePickVariant = useCallback(
    (type: SectionType, variant: SectionVariant, templateIndex?: number) => {
      insertSectionFromVariant(type, variant, templateIndex)
      setGalleryOpen(false)
      setGallerySectionType(null)
      setInsertTemplateIndex(undefined)
    },
    [insertSectionFromVariant],
  )

  const handleBrowseVariants = useCallback((type: SectionType, templateIndex?: number) => {
    setInsertTemplateIndex(templateIndex)
    setGallerySectionType(type)
    setGalleryOpen(true)
  }, [])

  const closeGallery = useCallback((open: boolean) => {
    setGalleryOpen(open)
    if (!open) {
      setGallerySectionType(null)
      setInsertTemplateIndex(undefined)
    }
  }, [])

  const handleGalleryPickVariant = useCallback(
    (variant: SectionVariant) => {
      if (!gallerySectionType) return
      handlePickVariant(gallerySectionType, variant, insertTemplateIndex)
    },
    [gallerySectionType, handlePickVariant, insertTemplateIndex],
  )

  return {
    galleryOpen,
    gallerySectionType,
    handlePickSectionType,
    handlePickVariant,
    handleBrowseVariants,
    handleGalleryPickVariant,
    closeGallery,
  }
}
