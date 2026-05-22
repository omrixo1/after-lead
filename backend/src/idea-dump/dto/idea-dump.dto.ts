import { Type } from 'class-transformer'
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator'

export const IDEA_NOTE_COLORS = [
  'none',
  'yellow',
  'pink',
  'blue',
  'mint',
  'lavender',
  'peach',
] as const

export type IdeaNoteColorDto = (typeof IDEA_NOTE_COLORS)[number]

export class CreateIdeaDumpFolderDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @IsIn([...IDEA_NOTE_COLORS])
  color!: IdeaNoteColorDto
}

export class UpdateIdeaDumpFolderDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string

  @IsOptional()
  @IsIn([...IDEA_NOTE_COLORS])
  color?: IdeaNoteColorDto
}

export class CreateIdeaDumpNoteDto {
  @IsString()
  body!: string

  @IsIn([...IDEA_NOTE_COLORS])
  color!: IdeaNoteColorDto

  @IsOptional()
  @IsUUID()
  folderId?: string | null

  @IsOptional()
  @IsISO8601()
  reminderAt?: string | null

  @IsOptional()
  @IsBoolean()
  pinned?: boolean
}

export class UpdateIdeaDumpNoteDto {
  @IsOptional()
  @IsString()
  body?: string

  @IsOptional()
  @IsIn([...IDEA_NOTE_COLORS])
  color?: IdeaNoteColorDto

  @IsOptional()
  @IsUUID()
  folderId?: string | null

  @IsOptional()
  @IsISO8601()
  reminderAt?: string | null

  @IsOptional()
  @IsBoolean()
  pinned?: boolean
}

class ImportIdeaDumpFolderDto {
  @IsUUID()
  id!: string

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string

  @IsIn([...IDEA_NOTE_COLORS])
  color!: IdeaNoteColorDto

  @IsISO8601()
  createdAt!: string

  @IsISO8601()
  updatedAt!: string
}

class ImportIdeaDumpNoteDto {
  @IsUUID()
  id!: string

  @IsString()
  body!: string

  @IsIn([...IDEA_NOTE_COLORS])
  color!: IdeaNoteColorDto

  @IsOptional()
  @IsUUID()
  folderId?: string | null

  @IsOptional()
  @IsISO8601()
  reminderAt?: string | null

  @IsOptional()
  @IsBoolean()
  pinned?: boolean

  @IsISO8601()
  createdAt!: string

  @IsISO8601()
  updatedAt!: string
}

export class ImportIdeaDumpWorkspaceDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportIdeaDumpFolderDto)
  folders!: ImportIdeaDumpFolderDto[]

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ImportIdeaDumpNoteDto)
  notes!: ImportIdeaDumpNoteDto[]
}
