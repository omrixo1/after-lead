import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

type TurnstileVerifyResponse = {
  success?: boolean
}

@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name)

  constructor(private readonly config: ConfigService) {}

  async verifyTurnstileToken(token: string, ip?: string): Promise<boolean> {
    const secret = this.config.get<string>('TURNSTILE_SECRET_KEY')
    if (!secret) {
      this.logger.error('TURNSTILE_SECRET_KEY is not configured')
      throw new ServiceUnavailableException(
        'Service de vérification indisponible. Réessayez dans un instant.',
      )
    }

    try {
      const response = await fetch(
        'https://challenges.cloudflare.com/turnstile/v0/siteverify',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret,
            response: token,
            remoteip: ip,
          }),
        },
      )

      if (!response.ok) {
        this.logger.error(`Turnstile siteverify HTTP ${response.status}`)
        throw new ServiceUnavailableException(
          'Service de vérification indisponible. Réessayez dans un instant.',
        )
      }

      const data = (await response.json()) as TurnstileVerifyResponse
      return data.success === true
    } catch (err) {
      if (err instanceof ServiceUnavailableException) throw err
      this.logger.error(
        'Turnstile siteverify request failed',
        err instanceof Error ? err.message : String(err),
      )
      throw new ServiceUnavailableException(
        'Service de vérification indisponible. Réessayez dans un instant.',
      )
    }
  }
}
