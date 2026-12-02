import { IsOptional, IsString, MinLength } from 'class-validator'

export class RefreshTokenDto {
  @IsString()
  @MinLength(16)
  refreshToken!: string

  /**
   * Optional current access JWT (may be expired). Used only to backfill
   * AuthSession.tenantId when the session row still has NULL — never User.tenantId.
   */
  @IsOptional()
  @IsString()
  accessToken?: string
}
