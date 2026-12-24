// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({ locale: 'fr', t: (key: string) => key }),
}))

import { loadClientGeo } from '@/lib/load-client-geo'
import { GovernorateCombobox } from './GovernorateCombobox'

describe('address dropdown alignment', () => {
  it('gouvernorat items are left-aligned and the list can portal (overlay)', async () => {
    await loadClientGeo()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(
        <GovernorateCombobox id="gov" value="" onChange={() => undefined} overlay />,
      )
    })
    const input = host.querySelector('input')!
    await act(async () => {
      input.focus()
      input.dispatchEvent(new Event('focus', { bubbles: true }))
    })
    const option = document.querySelector('[role="option"]')
    expect(option).toBeTruthy()
    expect(option!.className).toMatch(/justify-start/)
    expect(option!.className).toMatch(/text-start/)
    expect(host.contains(option)).toBe(false)
  })
})
