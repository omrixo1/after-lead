import type { LucideIcon } from 'lucide-react'

import { DriveBrandFileIcon } from '@/components/icons/drive-brand-file-icon'
import { driveFileIcon } from '@/lib/drive-file-icons'
import {
  driveFileBrandPlateClass,
  getDriveFileBrandKind,
  type DriveFileBrandKind,
} from '@/lib/drive-file-brand'
import { cn } from '@/lib/utils'

type DriveFileTypeIconProps = {
  mime: string
  name: string
  className?: string
  strokeWidth?: number
  brand?: DriveFileBrandKind | null
}

export function DriveFileTypeIcon({
  mime,
  name,
  className,
  strokeWidth = 1.75,
  brand: brandOverride,
}: DriveFileTypeIconProps) {
  const brand = brandOverride ?? getDriveFileBrandKind(mime, name)
  if (brand) {
    return <DriveBrandFileIcon brand={brand} className={className} />
  }

  const Icon: LucideIcon = driveFileIcon(mime, name)
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden />
}

type DriveFileBrandPlateProps = {
  mime: string
  name: string
}

/** Plaque d’aperçu immédiate (icône de marque, sans pulse gris). */
export function DriveFileBrandPlate({ mime, name }: DriveFileBrandPlateProps) {
  const brand = getDriveFileBrandKind(mime, name)
  if (!brand) return null

  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 flex items-center justify-center px-3 py-2',
        driveFileBrandPlateClass(brand),
      )}
    >
      <DriveBrandFileIcon brand={brand} className="h-11 w-10 shrink-0" />
    </div>
  )
}

/** @deprecated Utiliser DriveFileBrandPlate */
export const DriveOfficeBrandPlate = DriveFileBrandPlate
