// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TabBarActions, UrlTabs } from '@/components/layout/UrlTabs'

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const TABS = [
  { id: 'list', label: 'List' },
  { id: 'other', label: 'Other' },
]

describe('TabBarActions', () => {
  it('renders page actions on the tab bar row inside UrlTabs', () => {
    act(() => {
      root.render(
        <MemoryRouter>
          <UrlTabs tabs={TABS}>
            {() => (
              <TabBarActions fallbackClassName="fallback-row">
                <button type="button">Create</button>
              </TabBarActions>
            )}
          </UrlTabs>
        </MemoryRouter>,
      )
    })
    const tablist = host.querySelector('[role="tablist"]')!
    const barRow = tablist.closest('.flex.shrink-0')!
    expect(barRow.textContent).toContain('Create')
    expect(host.querySelector('[role="tabpanel"]')!.textContent).not.toContain('Create')
    expect(host.querySelector('.fallback-row')).toBeNull()
  })

  it('renders inline with the fallback wrapper when there is no tab bar', () => {
    act(() => {
      root.render(
        <TabBarActions fallbackClassName="fallback-row">
          <button type="button">Create</button>
        </TabBarActions>,
      )
    })
    expect(host.querySelector('.fallback-row')?.textContent).toBe('Create')
  })

  it('renders the `actions` prop on the tab bar row for every tab', () => {
    act(() => {
      root.render(
        <MemoryRouter initialEntries={['/?tab=other']}>
          <UrlTabs tabs={TABS} actions={<a href="/x">Settings</a>}>
            {(tab) => <p>{tab}</p>}
          </UrlTabs>
        </MemoryRouter>,
      )
    })
    const barRow = host.querySelector('[role="tablist"]')!.closest('.flex.shrink-0')!
    expect(barRow.textContent).toContain('Settings')
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe('other')
  })
})
