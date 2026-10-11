import type { IdeaNoteColor } from '@/lib/idea-dump-storage'

export type DriveFolderColor = IdeaNoteColor

export type DriveFolder = {
  id: string
  name: string
  color: DriveFolderColor
  parentFolderId: string | null
  createdAt: string
  updatedAt: string
}

export type DriveFile = {
  id: string
  name: string
  mime: string
  sizeBytes: number
  folderId: string | null
  url: string
  createdAt: string
  updatedAt: string
}

export type DriveWorkspace = {
  folders: DriveFolder[]
  files: DriveFile[]
}

export type DriveTrashMeta = {
  deletedAt: string
  purgeAt: string
  daysRemaining: number
}

export type DriveTrashFolder = DriveFolder &
  DriveTrashMeta & {
    fileCount: number
  }

export type DriveTrashFile = DriveFile & DriveTrashMeta

export type DriveTrash = {
  retentionDays: number
  folders: DriveTrashFolder[]
  files: DriveTrashFile[]
}
