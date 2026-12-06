import type { Location } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { getPendingLocation, markNavCommitted, setNavTarget } from '@/lib/nav-pending'

const loc = (key: string, pathname: string): Location => ({ key, pathname, search: '', hash: '', state: null })

describe('nav-pending', () => {
  it('is pending only between the router target and the committed location', () => {
    setNavTarget(loc('a', '/app'))
    expect(getPendingLocation()).toBeNull()
    markNavCommitted('a')
    expect(getPendingLocation()).toBeNull()

    setNavTarget(loc('b', '/app/orders'))
    expect(getPendingLocation()?.pathname).toBe('/app/orders')

    markNavCommitted('b')
    expect(getPendingLocation()).toBeNull()
  })
})
