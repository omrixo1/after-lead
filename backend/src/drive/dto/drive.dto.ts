import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator'

export const DRIVE_FOLDER_COLORS = [
  'none',
  'yellow',
  'pink',
  'blue',
  'mint',
  'lavender',
  'peach',
] as const

export type DriveFolderColorDto = (typeof DRIVE_FOLDER_COLORS)[number]

export class CreateDriveFolderDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @IsIn([...DRIVE_FOLDER_COLORS])
  color!: DriveFolderColorDto

  /** `null` ou absent = dossier à la racine Drive. */
  @IsOptional()
  @IsUUID()
  parentFolderId?: string | null
}

export class UpdateDriveFolderDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string

  @IsOptional()
  @IsIn([...DRIVE_FOLDER_COLORS])
  color?: DriveFolderColorDto
}

export class UpdateDriveFileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  name?: string

  @IsOptional()
  @IsUUID()
  folderId?: string | null
}
