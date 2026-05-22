import { IsEnum, IsOptional } from 'class-validator'

export enum ReturnReceiptConditionEnum {
  SELLABLE = 'SELLABLE',
  DAMAGED = 'DAMAGED',
}

export class ConfirmReturnReceivedDto {
  @IsOptional()
  @IsEnum(ReturnReceiptConditionEnum)
  condition?: ReturnReceiptConditionEnum
}
