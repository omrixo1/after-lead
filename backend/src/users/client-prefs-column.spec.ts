import { UsersService, resetClientPrefsColumnReadyForTests, setClientPrefsColumnReadyForTests } from './users.service'

describe('UsersService.getPreferences — clientPrefs column probe', () => {
  afterEach(() => {
    resetClientPrefsColumnReadyForTests()
  })

  it('omits clientPrefs on reads when the column is absent', async () => {
    setClientPrefsColumnReadyForTests(false)
    const findUnique = jest.fn(async () => ({
      weeklyDigest: true,
      securityAlerts: true,
      locale: 'fr',
      timezone: 'Europe/Paris',
      fontScale: 'normal',
      cardDensity: 'comfortable',
      sidebarSize: 'normal',
      contentWidth: 'wide',
      appearance: {},
      navState: {},
    }))
    const prisma = {
      userPreference: { findUnique },
      membership: { findFirst: jest.fn(async () => null) },
    }
    const svc = new UsersService(prisma as never, {} as never, {} as never)
    const res = await svc.getPreferences('u1', 't1')
    expect(res.clientPrefs).toEqual({})
    expect(res.clientPrefsEnabled).toBe(false)
    expect(findUnique).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      omit: { clientPrefs: true },
    })
  })
})