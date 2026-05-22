import { ArrayMinSize, IsArray, IsOptional, IsString, Matches, IsUUID } from 'class-validator'

export class MarkHrEarningsPaidDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  userIds!: string[]

  /** Mois cible `YYYY-MM` (optionnel : sans filtre de mois, tout PENDING pour ces utilisateurs). */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}$/)
  month?: string
}
