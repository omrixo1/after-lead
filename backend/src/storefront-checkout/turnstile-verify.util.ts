import type { ConfigService } from '@nestjs/config'

/**
 * Vérifie Turnstile si `TURNSTILE_SECRET_KEY` est configuré et qu’un token est fourni.
 * Sinon no-op (seam pour brancher Cloudflare plus tard).
 */
export async function verifyTurnstileIfConfigured(
  config: ConfigService,
  token: string | undefined,
  ip?: string,
): Promise<boolean> {
  const secret = config.get<string>('TURNSTILE_SECRET_KEY')?.trim()
  const trimmed = token?.trim()
  if (!secret || !trimmed) return true

  const response = await fetch(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        response: trimmed,
        remoteip: ip,
      }),
    },
  )
  if (!response.ok) return false
  const data = (await response.json()) as { success?: boolean }
  return data.success === true
}
