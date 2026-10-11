export type DrivePendingUpload = {
  id: string
  name: string
  sizeBytes: number
  mime: string
  folderId: string | null
}

export function createDrivePendingUpload(file: File, folderId?: string | null): DrivePendingUpload {
  return {
    id: `pending-${crypto.randomUUID()}`,
    name: file.name,
    sizeBytes: file.size,
    mime: file.type || 'application/octet-stream',
    folderId: folderId ?? null,
  }
}

export function drivePendingUploadsForFolder(
  pending: DrivePendingUpload[],
  folderId: string | null,
): DrivePendingUpload[] {
  return pending.filter((p) => (p.folderId ?? null) === folderId)
}
