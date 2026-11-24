// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiFetch = vi.hoisted(() => vi.fn())
vi.mock('@/lib/api', () => ({ apiFetch, ApiError: class ApiError extends Error {} }))

import { getPreferences, patchPreferences, userPreferencesQueryKey } from '@/lib/me-api'
import { queryClient } from '@/lib/query-client'

const prefs = { locale: 'fr', timezone: 'Africa/Tunis' }

describe('shared user preferences', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    queryClient.clear()
  })

  it('locale, appearance and nav-groups loading together make ONE request', async () => {
    apiFetch.mockResolvedValue(prefs)
    const results = await Promise.all([getPreferences('t'), getPreferences('t'), getPreferences('t')])
    expect(results.every((r) => r === results[0])).toBe(true)
    expect(apiFetch).toHaveBeenCalledTimes(1)
  })

  it('reuses the copy for 10 minutes', async () => {
    apiFetch.mockResolvedValue(prefs)
    await getPreferences('t')
    await getPreferences('t')
    expect(apiFetch).toHaveBeenCalledTimes(1)
    vi.useFakeTimers()
    vi.setSystemTime(Date.now() + 11 * 60_000)
    await getPreferences('t')
    vi.useRealTimers()
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })

  it('a patch updates the shared copy without another GET', async () => {
    apiFetch.mockResolvedValueOnce(prefs)
    await getPreferences('t')
    apiFetch.mockResolvedValueOnce({ ...prefs, locale: 'ar' })
    await patchPreferences('t', { locale: 'ar' })
    expect(queryClient.getQueryData(userPreferencesQueryKey)).toMatchObject({ locale: 'ar' })
    await expect(getPreferences('t')).resolves.toMatchObject({ locale: 'ar' })
    expect(apiFetch).toHaveBeenCalledTimes(2)
  })
})
