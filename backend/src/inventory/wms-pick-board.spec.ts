import { MembershipRole, PickTaskStatus } from '@prisma/client'

import { eligiblePickers, pickLineProgress } from './wms-pick-board'
import { WmsPickService } from './wms-pick.service'

describe('pick board helpers', () => {
  it('eligible pickers mirror the warehouse scope rules', () => {
    const pickers = eligiblePickers(
      [
        { userId: 'owner', role: MembershipRole.OWNER, name: 'Owner', warehouseIds: ['wh2'], teamPermissions: [] },
        { userId: 'free', role: MembershipRole.PREPARATEUR, name: 'Free', warehouseIds: [], teamPermissions: [] },
        { userId: 'here', role: MembershipRole.PREPARATEUR, name: 'Here', warehouseIds: ['wh1'], teamPermissions: [] },
        { userId: 'there', role: MembershipRole.PREPARATEUR, name: 'There', warehouseIds: ['wh2'], teamPermissions: [] },
        {
          userId: 'mgr',
          role: MembershipRole.PREPARATEUR,
          name: 'Mgr',
          warehouseIds: ['wh2'],
          teamPermissions: [['wms.all_warehouses']],
        },
        { userId: 'agent', role: MembershipRole.AGENT, name: 'Agent', warehouseIds: [], teamPermissions: [] },
      ],
      'wh1',
    )
    expect(pickers.map((p) => p.id)).toEqual(['free', 'here', 'mgr', 'owner'])
  })

  it('progress counts picked and short lines as done', () => {
    expect(
      pickLineProgress([
        { qtyExpected: 2, qtyPicked: 2, shortReason: null },
        { qtyExpected: 2, qtyPicked: 0, shortReason: 'Rupture' },
        { qtyExpected: 1, qtyPicked: 0, shortReason: null },
      ]),
    ).toEqual({ done: 2, total: 3 })
  })
})

describe('WmsPickService.assignTask', () => {
  function makeSvc(task: { status: PickTaskStatus; assignedUserId: string | null }, updated = 1) {
    const updateMany = jest.fn().mockResolvedValue({ count: updated })
    const prisma = {
      pickTask: {
        findFirst: jest.fn().mockResolvedValue({ id: 'task1', warehouseId: 'wh1', ...task }),
        updateMany,
      },
    }
    const svc = new WmsPickService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never)
    jest.spyOn(svc, 'pickersFor').mockResolvedValue({
      pickers: [{ id: 'me', name: 'Me' }, { id: 'other', name: 'Other' }],
      names: new Map(),
    })
    return { svc, updateMany }
  }

  it('claims an open task assigned to someone else (e.g. the agent who sent it)', async () => {
    const { svc, updateMany } = makeSvc({ status: PickTaskStatus.OPEN, assignedUserId: 'agent' })
    await expect(svc.assignTask('t1', 'task1', 'me', { claim: true })).resolves.toEqual({
      id: 'task1',
      assignedUserId: 'me',
    })
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ assignedUserId: 'agent' }),
        data: { assignedUserId: 'me' },
      }),
    )
  })

  it('refuses to claim a task another picker is already picking', async () => {
    const { svc, updateMany } = makeSvc({ status: PickTaskStatus.IN_PROGRESS, assignedUserId: 'other' })
    await expect(svc.assignTask('t1', 'task1', 'me', { claim: true })).rejects.toMatchObject({ status: 409 })
    expect(updateMany).not.toHaveBeenCalled()
  })

  it('manager assign: ineligible picker refused, finished task refused, lost race → 409', async () => {
    await expect(
      makeSvc({ status: PickTaskStatus.OPEN, assignedUserId: null }).svc.assignTask('t1', 'task1', 'stranger'),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      makeSvc({ status: PickTaskStatus.DONE, assignedUserId: null }).svc.assignTask('t1', 'task1', 'me'),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      makeSvc({ status: PickTaskStatus.OPEN, assignedUserId: null }, 0).svc.assignTask('t1', 'task1', 'other'),
    ).rejects.toMatchObject({ status: 409 })
    await expect(
      makeSvc({ status: PickTaskStatus.IN_PROGRESS, assignedUserId: 'other' }).svc.assignTask('t1', 'task1', null),
    ).resolves.toEqual({ id: 'task1', assignedUserId: null })
  })
})
