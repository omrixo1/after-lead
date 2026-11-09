/** Length/angle units for the CAD room drawer. Geometry is stored as meters rounded to 1 mm. */

export type LengthUnit = 'm' | 'cm' | 'mm'

export type CadSettings = {
  units: LengthUnit
  /** Display decimals for the active unit (m: 2–3, cm: 0–1, mm: 0). */
  precision: number
  wallThicknessMm: number
}

export const DEFAULT_CAD: CadSettings = {
  units: 'm',
  precision: 2,
  wallThicknessMm: 200,
}

export function toMm(meters: number): number {
  return Math.round(meters * 1000)
}

export function fromMm(mm: number): number {
  return mm / 1000
}

/** Round meters to nearest millimeter to avoid float drift. */
export function quantizeM(meters: number): number {
  return fromMm(toMm(meters))
}

export function quantizePoint(p: { x: number; y: number }): { x: number; y: number } {
  return { x: quantizeM(p.x), y: quantizeM(p.y) }
}

export function metersToUnit(meters: number, unit: LengthUnit): number {
  if (unit === 'mm') return toMm(meters)
  if (unit === 'cm') return meters * 100
  return meters
}

export function unitToMeters(value: number, unit: LengthUnit): number {
  if (unit === 'mm') return fromMm(Math.round(value))
  if (unit === 'cm') return quantizeM(value / 100)
  return quantizeM(value)
}

/**
 * Parse a typed length: `12`, `12.5`, `350cm`, `3m50`, `3m50cm`, `3500mm`, `12 m`.
 * Returns meters or null if invalid.
 */
export function parseLengthInput(raw: string, defaultUnit: LengthUnit = 'm'): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '')
  if (!s) return null

  // 3m50 / 3m50cm
  const mCm = /^(\d+(?:[.,]\d+)?)m(\d{1,2})(?:cm)?$/.exec(s)
  if (mCm) {
    const m = Number(mCm[1]!.replace(',', '.'))
    const cm = Number(mCm[2])
    if (!Number.isFinite(m) || !Number.isFinite(cm)) return null
    return quantizeM(m + cm / 100)
  }

  const withUnit = /^(-?\d+(?:[.,]\d+)?)(mm|cm|m)$/.exec(s)
  if (withUnit) {
    const n = Number(withUnit[1]!.replace(',', '.'))
    if (!Number.isFinite(n)) return null
    return unitToMeters(n, withUnit[2] as LengthUnit)
  }

  const bare = /^(-?\d+(?:[.,]\d+)?)$/.exec(s)
  if (bare) {
    const n = Number(bare[1]!.replace(',', '.'))
    if (!Number.isFinite(n)) return null
    return unitToMeters(n, defaultUnit)
  }

  return null
}

export function formatLength(meters: number, unit: LengthUnit, precision?: number): string {
  const p =
    precision ?? (unit === 'm' ? 2 : unit === 'cm' ? 1 : 0)
  const v = metersToUnit(meters, unit)
  const rounded = Number(v.toFixed(p))
  return `${rounded} ${unit}`
}

export function formatAngle(deg: number, precision = 0): string {
  let d = deg % 360
  if (d < 0) d += 360
  return `${d.toFixed(precision)}°`
}

export function parseAngleInput(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/°/g, '').replace(/\s+/g, '')
  if (!s) return null
  const n = Number(s.replace(',', '.'))
  if (!Number.isFinite(n)) return null
  return n
}

export function normalizeCadSettings(raw: unknown): CadSettings {
  const o = (raw ?? {}) as Partial<CadSettings>
  const units: LengthUnit = o.units === 'cm' || o.units === 'mm' ? o.units : 'm'
  return {
    units,
    precision: typeof o.precision === 'number' ? o.precision : DEFAULT_CAD.precision,
    wallThicknessMm:
      typeof o.wallThicknessMm === 'number' ? o.wallThicknessMm : DEFAULT_CAD.wallThicknessMm,
  }
}
