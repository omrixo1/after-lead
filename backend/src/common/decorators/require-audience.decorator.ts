import { SetMetadata } from '@nestjs/common'

import type { TokenAudience } from '../../auth/token-audience'

export const REQUIRE_AUDIENCE_KEY = 'requireAudience'

/** Exige un claim JWT `aud` parmi les audiences listées. */
export const RequireAudience = (...audiences: TokenAudience[]) =>
  SetMetadata(REQUIRE_AUDIENCE_KEY, audiences)
