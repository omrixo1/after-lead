import { BadRequestException, NotFoundException } from '@nestjs/common'

import {
  assertLegacyManifestEditingOn,
  isLegacyManifestEditingEnabled,
  isShipperFulfillmentEnabled,
  isWarehouseAutoReleaseEnabled,
  assertInternalDeliveryOn,
  assertWmsVisualDesignerOn,
  isInternalDeliveryEnabled,
  isWmsVisualDesignerEnabled,
} from './feature-flags'

describe('FEATURE_INTERNAL_DELIVERY', () => {
  const prev = process.env.FEATURE_INTERNAL_DELIVERY

  afterEach(() => {
    if (prev === undefined) delete process.env.FEATURE_INTERNAL_DELIVERY
    else process.env.FEATURE_INTERNAL_DELIVERY = prev
  })

  it('defaults to false when unset', () => {
    delete process.env.FEATURE_INTERNAL_DELIVERY
    expect(isInternalDeliveryEnabled()).toBe(false)
  })

  it.each(['false', '0', 'off', 'no', ''])('disabled for %j', (v) => {
    process.env.FEATURE_INTERNAL_DELIVERY = v
    expect(isInternalDeliveryEnabled()).toBe(false)
  })

  it.each(['true', '1', 'yes', 'on', 'TRUE'])('enabled for %j', (v) => {
    process.env.FEATURE_INTERNAL_DELIVERY = v
    expect(isInternalDeliveryEnabled()).toBe(true)
  })

  it('assertInternalDeliveryOn → 404 when off', () => {
    process.env.FEATURE_INTERNAL_DELIVERY = 'false'
    expect(() => assertInternalDeliveryOn()).toThrow(NotFoundException)
  })
})

describe('WMS_VISUAL_DESIGNER', () => {
  const prev = process.env.WMS_VISUAL_DESIGNER

  afterEach(() => {
    if (prev === undefined) delete process.env.WMS_VISUAL_DESIGNER
    else process.env.WMS_VISUAL_DESIGNER = prev
  })

  it('defaults to off when unset, and designer writes 404', () => {
    delete process.env.WMS_VISUAL_DESIGNER
    expect(isWmsVisualDesignerEnabled()).toBe(false)
    expect(() => assertWmsVisualDesignerOn()).toThrow(NotFoundException)
  })

  it.each(['false', '0', ''])('off for %j', (v) => {
    process.env.WMS_VISUAL_DESIGNER = v
    expect(isWmsVisualDesignerEnabled()).toBe(false)
  })

  it('on only when explicitly enabled', () => {
    process.env.WMS_VISUAL_DESIGNER = 'true'
    expect(isWmsVisualDesignerEnabled()).toBe(true)
  })
})

describe('single-flow flags (scan modal is the only way to send)', () => {
  const names = ['FEATURE_SHIPPER_FULFILLMENT', 'FEATURE_WAREHOUSE_AUTO_RELEASE', 'FEATURE_LEGACY_MANIFESTS'] as const
  const prev = Object.fromEntries(names.map((n) => [n, process.env[n]]))

  afterEach(() => {
    for (const n of names) {
      if (prev[n] === undefined) delete process.env[n]
      else process.env[n] = prev[n]
    }
  })

  it('are all off when unset', () => {
    for (const n of names) delete process.env[n]
    expect(isShipperFulfillmentEnabled()).toBe(false)
    expect(isWarehouseAutoReleaseEnabled()).toBe(false)
    expect(isLegacyManifestEditingEnabled()).toBe(false)
  })

  it('turn on with true', () => {
    for (const n of names) process.env[n] = 'true'
    expect(isShipperFulfillmentEnabled()).toBe(true)
    expect(isWarehouseAutoReleaseEnabled()).toBe(true)
    expect(isLegacyManifestEditingEnabled()).toBe(true)
  })

  it('manual manifest editing → 400 when off', () => {
    delete process.env.FEATURE_LEGACY_MANIFESTS
    expect(() => assertLegacyManifestEditingOn()).toThrow(BadRequestException)
  })
})
