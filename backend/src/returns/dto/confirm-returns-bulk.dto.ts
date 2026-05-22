import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsOptional, IsString } from 'class-validator'

import { ReturnReceiptConditionEnum } from './confirm-return-received.dto'

export class ConfirmReturnsBulkDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  orderIds!: string[]

  @IsOptional()
  @IsEnum(ReturnReceiptConditionEnum)
  condition?: ReturnReceiptConditionEnum
}
