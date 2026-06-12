import { IsArray, IsOptional, IsString } from 'class-validator'

export class MutateStorefrontCollectionProductsDto {
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assign?: string[]

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  unassign?: string[]

  @IsOptional()
  @IsString()
  tenantId?: string
}
