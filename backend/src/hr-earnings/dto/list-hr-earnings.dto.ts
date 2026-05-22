import { HrTaskEarningStatus } from '@prisma/client'
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator'

export class ListHrEarningsDto {
  @IsOptional()
  @IsString()
  userId?: string

  @IsOptional()
  @IsEnum(HrTaskEarningStatus)
  status?: HrTaskEarningStatus

  @IsOptional()
  @IsDateString()
  from?: string

  @IsOptional()
  @IsDateString()
  to?: string
}
