import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator'

export class ListWorkPurchasesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number

  /** Curseur = `WorkPurchase.id` de la dernière ligne de la page précédente. */
  @IsOptional()
  @IsString()
  cursor?: string
}
