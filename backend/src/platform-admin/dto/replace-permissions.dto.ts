import { PlatformPermission } from '@prisma/client'
import { ArrayUnique, IsArray, IsEnum } from 'class-validator'

export class ReplacePermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsEnum(PlatformPermission, { each: true })
  permissions!: PlatformPermission[]
}
