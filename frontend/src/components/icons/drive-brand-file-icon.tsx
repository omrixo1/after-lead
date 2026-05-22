import type { Icon } from '@phosphor-icons/react'
import { FileArchive } from '@phosphor-icons/react/dist/icons/FileArchive'
import { FileAudio } from '@phosphor-icons/react/dist/icons/FileAudio'
import { FileCsv } from '@phosphor-icons/react/dist/icons/FileCsv'
import { FileDoc } from '@phosphor-icons/react/dist/icons/FileDoc'
import { FileTxt } from '@phosphor-icons/react/dist/icons/FileTxt'
import { FileVideo } from '@phosphor-icons/react/dist/icons/FileVideo'
import { FileXls } from '@phosphor-icons/react/dist/icons/FileXls'
import { FileZip } from '@phosphor-icons/react/dist/icons/FileZip'

import { FilePdfIcon } from '@/components/icons/file-pdf'
import { FilePptIcon } from '@/components/icons/file-ppt'
import type { DriveFileBrandKind } from '@/lib/drive-file-brand'
import { cn } from '@/lib/utils'

function BrandPhosphor({
  Icon: PhosphorIcon,
  color,
  className,
}: {
  Icon: Icon
  color: string
  className?: string
}) {
  return (
    <PhosphorIcon
      weight="fill"
      className={cn('size-full shrink-0', className)}
      style={{ color }}
      aria-hidden
    />
  )
}

const BRAND_PHOSPHOR: Record<
  Exclude<DriveFileBrandKind, 'pdf' | 'ppt'>,
  { Icon: Icon; color: string }
> = {
  audio: { Icon: FileAudio, color: '#E37400' },
  zip: { Icon: FileZip, color: '#5F6368' },
  archive: { Icon: FileArchive, color: '#5F6368' },
  video: { Icon: FileVideo, color: '#9334E6' },
  document: { Icon: FileDoc, color: '#1A73E8' },
  spreadsheet: { Icon: FileXls, color: '#188038' },
  csv: { Icon: FileCsv, color: '#188038' },
  text: { Icon: FileTxt, color: '#5F6368' },
}

type DriveBrandFileIconProps = {
  brand: DriveFileBrandKind
  className?: string
}

/** Icônes fichier de marque (Phosphor / shadcn) pour les cartes Drive. */
export function DriveBrandFileIcon({ brand, className }: DriveBrandFileIconProps) {
  if (brand === 'pdf') return <FilePdfIcon className={className} />
  if (brand === 'ppt') return <FilePptIcon className={className} />

  const { Icon, color } = BRAND_PHOSPHOR[brand]
  return <BrandPhosphor Icon={Icon} color={color} className={className} />
}
