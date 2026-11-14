import { describe, expect, it } from 'vitest'

import type { WmsPackQueueRow, WmsPickBoard, WmsPickBoardTask } from '@/lib/inventory-api'
import { nextPackOrder, nextPickTask, stationOrderRef } from './next-order'

const task = (id: string, over: Partial<WmsPickBoardTask> = {}): WmsPickBoardTask => ({
  id,
  status: 'OPEN',
  waveId: null,
  createdAt: '2026-11-14T10:00:00.000Z',
  order: { id: `o-${id}`, externalNumber: id, customerName: 'C' },
  assignee: null,
  done: 0,
  total: 2,
  ...over,
})
const board = (tasks: WmsPickBoardTask[]): WmsPickBoard => ({ tasks, ordersWithoutTask: [], pickers: [] })

const row = (id: string, packStatus: WmsPackQueueRow['packStatus'] = null): WmsPackQueueRow => ({
  id,
  externalNumber: id,
  customerName: 'C',
  updatedAt: '2026-11-14T10:00:00.000Z',
  units: 1,
  warehouse: null,
  carrierAccount: null,
  pickState: 'PICKED',
  picker: null,
  packStatus,
  prepack: null,
})

describe('next order after pick', () => {
  it('takes my next task before claiming a free one', () => {
    const b = board([task('free'), task('mine', { assignee: { id: 'me', name: 'Me' } })])
    expect(nextPickTask(b, 'me', 'cur')).toEqual({ id: 'mine', claim: false })
  })

  it('claims the oldest unassigned task, skipping the current, others’ and wave tasks', () => {
    const b = board([
      task('cur', { assignee: { id: 'me', name: 'Me' } }),
      task('theirs', { assignee: { id: 'bob', name: 'Bob' } }),
      task('wave', { waveId: 'w1' }),
      task('free'),
    ])
    expect(nextPickTask(b, 'me', 'cur')).toEqual({ id: 'free', claim: true })
  })

  it('returns null when nothing is left', () => {
    expect(nextPickTask(board([task('cur'), task('done', { done: 2 })]), 'me', 'cur')).toBeNull()
  })
})

describe('next order after pack', () => {
  it('skips the current order and orders someone is already packing', () => {
    expect(nextPackOrder([row('cur'), row('busy', 'OPEN'), row('next')], 'cur')).toBe('next')
  })

  it('falls back to an open pack, then null', () => {
    expect(nextPackOrder([row('cur'), row('busy', 'OPEN')], 'cur')).toBe('busy')
    expect(nextPackOrder([row('cur')], 'cur')).toBeNull()
  })
})

describe('station order ref', () => {
  it('shows « #1026 » whether or not the number carries the #', () => {
    expect(stationOrderRef({ id: 'abc', externalNumber: '1026' })).toBe('#1026')
    expect(stationOrderRef({ id: 'abc', externalNumber: '#1026' })).toBe('#1026')
    expect(stationOrderRef({ id: 'cmabcdef123456', externalNumber: null })).toBe('123456')
  })
})
