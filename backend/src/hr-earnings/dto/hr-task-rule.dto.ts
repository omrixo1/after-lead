import { HrTaskEventType } from '@prisma/client'
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator'

export class CreateHrTaskRuleDto {
  @IsString()
  roleId!: string

  @IsString()
  hrTaskId!: string

  @IsEnum(HrTaskEventType)
  eventType!: HrTaskEventType

  @IsNumber()
  @Min(0)
  priceTnd!: number

  @IsOptional()
  @IsBoolean()
  isActive?: boolean
}

export class UpdateHrTaskRuleDto {
  @IsOptional()
  @IsString()
  roleId?: string

  @IsOptional()
  @IsString()
  hrTaskId?: string

  @IsOptional()
  @IsEnum(HrTaskEventType)
  eventType?: HrTaskEventType

  @IsOptional()
  @IsNumber()
  @Min(0)
  priceTnd?: number

  @IsOptional()
  @IsBoolean()
  isActive?: boolean
}
