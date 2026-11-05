import { describe, expect, it } from 'vitest'

import { edgeLength } from '@afterlead/shared'

import {
  doorOnWallPose,
  resizeWall,
  roomSummary,
} from '@/pages/wms/layout/designer/roomCad'
import { buildReadyShape } from '@/pages/wms/layout/designer/roomShapes'
import { parseLengthInput, quantizeM } from '@/pages/wms/layout/designer/units'

/**
 * Acceptance: L-shape 20×15 with 8×6 cut-out by typed lengths,
 * edit one wall to 1850 cm, place a 3 m door 2 m from the corner.
 */
describe('room CAD acceptance', () => {
  it('builds L-shape 20×15 with 8×6 cut-out from typed dims', () => {
    const w = parseLengthInput('20', 'm')!
    const d = parseLengthInput('15', 'm')!
    const cutW = parseLengthInput('8', 'm')!
    const cutD = parseLengthInput('6', 'm')!
    const room = buildReadyShape('l_shape', { w, d, cutW, cutD })
    expect(room).toHaveLength(6)
    const s = roomSummary(room)
    expect(s.boundW).toBe(20)
    expect(s.boundD).toBe(15)
    // Area = 20*15 - 8*6 = 252
    expect(s.areaM2).toBeCloseTo(252, 1)
    expect(quantizeM(edgeLength(room[0]!, room[1]!))).toBe(20)
  })

  it('resizes top wall from 20 m to 1850 cm', () => {
    const room = buildReadyShape('l_shape', { w: 20, d: 15, cutW: 8, cutD: 6 })
    const target = parseLengthInput('1850cm', 'cm')!
    expect(target).toBe(18.5)
    const next = resizeWall(room, 0, target, 'end')
    expect(quantizeM(edgeLength(next[0]!, next[1]!))).toBe(18.5)
  })

  it('places a 3 m door 2 m from the start corner', () => {
    const room = buildReadyShape('l_shape', { w: 20, d: 15, cutW: 8, cutD: 6 })
    const pose = doorOnWallPose(room, 0, 2, 3)
    expect(pose).not.toBeNull()
    expect(pose!.width).toBe(3)
    const cx = pose!.x + pose!.width / 2
    const cy = pose!.y + pose!.height / 2
    const a = room[0]!
    const along = Math.hypot(cx - a.x, cy - a.y)
    expect(along).toBeCloseTo(3.5, 1)
  })
})
