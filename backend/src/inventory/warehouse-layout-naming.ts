import type { WarehouseZoneType } from '@prisma/client'

import { ZONE_CODE_LETTER } from './warehouse-layout.types'

const TOKEN_RE = /\{(zone|aisle|bay|level|position)\}/gi

/** Level index 1 → A, 2 → B, … 26 → Z, 27 → AA */
export function levelToLetter(level: number): string {
  const n = Math.max(1, Math.floor(level))
  let x = n
  let out = ''
  while (x > 0) {
    const rem = (x - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    x = Math.floor((x - 1) / 26)
  }
  return out || 'A'
}

export function padBay(bay: number, width = 2): string {
  return String(Math.max(0, Math.floor(bay))).padStart(width, '0')
}

export function zoneLetter(
  zoneType: WarehouseZoneType | null | undefined,
  fallbackName?: string | null,
): string {
  if (zoneType && ZONE_CODE_LETTER[zoneType]) return ZONE_CODE_LETTER[zoneType]!
  const fromName = (fallbackName ?? '').trim().charAt(0).toUpperCase()
  if (/[A-Z]/.test(fromName)) return fromName
  return 'A'
}

/**
 * Apply naming rule. Unknown tokens left untouched.
 * Tokens: {zone} {aisle} {bay} {level} {position}
 */
export function applyNamingRule(
  rule: string,
  parts: {
    zone: string
    aisle: string
    bay: number
    level: number
    position: number
  },
): string {
  const aisle = parts.aisle.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'X'
  const bay = padBay(parts.bay)
  const level = levelToLetter(parts.level)
  const position = String(Math.max(1, Math.floor(parts.position)))
  const zone = (parts.zone || 'A').toUpperCase().slice(0, 2)
  return rule.replace(TOKEN_RE, (_, token: string) => {
    switch (token.toLowerCase()) {
      case 'zone':
        return zone
      case 'aisle':
        return aisle
      case 'bay':
        return bay
      case 'level':
        return level
      case 'position':
        return position
      default:
        return _
    }
  })
}

export function locationBarcodeFromCode(code: string): string {
  return `LOC-${code.replace(/[^A-Z0-9]/gi, '').toUpperCase()}`
}

export function cellKey(bay: number, level: number, position: number): string {
  return `${bay}-${level}-${position}`
}
