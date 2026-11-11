import { BadRequestException } from '@nestjs/common'
import { isIP } from 'net'
import { apiMessage } from '../../common/api-text'

const PRIVATE_HOSTS = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal'])

/** Rejette http, localhost et IP privées (SSRF). Autorise le privé uniquement en development. */
export function assertSafePublicHttpsUrl(
  raw: string,
  opts?: { allowPrivateInDev?: boolean; nodeEnv?: string },
): string {
  const trimmed = raw.trim().replace(/\/$/, '')
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new BadRequestException(apiMessage('apps.invalidSiteUrl'))
  }
  if (parsed.protocol !== 'https:') {
    throw new BadRequestException(apiMessage('apps.siteUrlMustHttps'))
  }

  const host = parsed.hostname.toLowerCase()
  const allowPrivate =
    opts?.allowPrivateInDev === true ||
    (opts?.nodeEnv ?? process.env.NODE_ENV) === 'development'

  if (PRIVATE_HOSTS.has(host) || host.endsWith('.localhost')) {
    if (!allowPrivate) throw new BadRequestException(apiMessage('apps.localUrlForbidden'))
    return trimmed
  }

  const ipVersion = isIP(host)
  if (ipVersion && isPrivateOrReservedIp(host)) {
    if (!allowPrivate) throw new BadRequestException(apiMessage('apps.privateIpForbidden'))
    return trimmed
  }

  // Bloque les noms qui résolvent typiquement en metadata (heuristique)
  if (host === '169.254.169.254') {
    throw new BadRequestException(apiMessage('apps.reservedIpForbidden'))
  }

  return trimmed
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (ip === '::1' || ip === '0:0:0:0:0:0:0:1') return true
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80')) return true

  const parts = ip.split('.').map((p) => Number(p))
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false
  const [a, b] = parts
  if (a === 10) return true
  if (a === 127) return true
  if (a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  return false
}
