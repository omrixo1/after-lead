import { Type } from 'class-transformer'
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator'

export class ListCodOrdersTableDto {
  @IsString()
  shopDomain!: string

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  per_page?: number

  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string

  @IsOptional()
  @IsString()
  @MaxLength(400)
  search?: string

  /** `all` ou statut COD Prisma (ex. `pending`, `confirmed`). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  cod_status?: string

  @IsOptional()
  @IsIn(['all', 'pending', 'authorized'])
  financial?: 'all' | 'pending' | 'authorized'

  /** Filtre paiement : toutes / COD / prépayé (UniversalOrder.isCod). */
  @IsOptional()
  @IsIn(['all', 'cod', 'prepaid'])
  payment_type?: 'all' | 'cod' | 'prepaid'

  @IsOptional()
  @IsString()
  @MaxLength(64)
  created_at_min?: string

  @IsOptional()
  @IsString()
  @MaxLength(64)
  created_at_max?: string

  /** Super-admin sans tenant dans le JWT, ou précision explicite du tenant ERP. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  tenantId?: string
}
