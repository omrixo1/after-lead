// @vitest-environment happy-dom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SearchResults } from './search-results'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/lib/i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${Object.entries(params).map(([k, v]) => `${k}=${v}`).join(',')}` : key,
  }),
}))

describe('SearchResults', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    vi.useFakeTimers()
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    host.remove()
    vi.useRealTimers()
  })

  function render(
    props: Partial<ComponentProps<typeof SearchResults>> & { query: string; children?: ReactNode },
  ) {
    act(() => {
      root.render(
        <SearchResults
          isPending={false}
          isFetching={false}
          isFetched={false}
          itemCount={0}
          {...props}
        >
          {props.children}
        </SearchResults>,
      )
    })
  }

  it('shows idle hint when query is empty', () => {
    render({ query: '' })
    expect(host.querySelector('[data-testid="search-results-idle"]')?.textContent).toContain(
      'searchResults.idleHint',
    )
  })

  it('shows skeleton on a slow first search (after 120 ms), not before', () => {
    render({ query: 'wax', isPending: true, isFetching: true, isFetched: false, itemCount: 0 })
    expect(host.querySelector('[data-testid="search-results-skeleton"]')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(120)
    })
    expect(host.querySelector('[data-testid="search-results-skeleton"]')).toBeTruthy()
    expect(host.querySelectorAll('[data-testid="search-results-skeleton-row"]')).toHaveLength(4)
  })

  it('keeps previous rows dimmed with a top bar while refining', () => {
    render({
      query: 'wa',
      isPending: false,
      isFetching: true,
      isFetched: false,
      itemCount: 2,
      children: (
        <>
          <li>A</li>
          <li>B</li>
        </>
      ),
    })
    act(() => {
      vi.advanceTimersByTime(120)
    })
    expect(host.querySelector('[data-testid="search-results-refining-bar"]')).toBeTruthy()
    const list = host.querySelector('[data-testid="search-results-list"]')
    expect(list?.getAttribute('aria-busy')).toBe('true')
    expect(list?.className).toContain('opacity-[0.55]')
    expect(list?.textContent).toContain('A')
  })

  it('never shows « Aucun produit » before the request for that query ends', () => {
    render({
      query: 'wax',
      isPending: true,
      isFetching: true,
      isFetched: false,
      itemCount: 0,
    })
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(host.querySelector('[data-testid="search-results-empty"]')).toBeNull()
    expect(host.querySelector('[data-testid="search-results-skeleton"]')).toBeTruthy()

    // Still fetching after skeleton min hold — still no empty.
    render({
      query: 'wax',
      isPending: false,
      isFetching: true,
      isFetched: false,
      itemCount: 0,
    })
    expect(host.querySelector('[data-testid="search-results-empty"]')).toBeNull()

    render({
      query: 'wax',
      isPending: false,
      isFetching: false,
      isFetched: true,
      itemCount: 0,
    })
    act(() => {
      vi.advanceTimersByTime(250)
    })
    expect(host.querySelector('[data-testid="search-results-empty"]')?.textContent).toContain(
      'query=wax',
    )
  })

  it('ignores a stale empty: refining with previous rows stays until the newer fetch settles', () => {
    render({
      query: 'wax2',
      isPending: false,
      isFetching: true,
      isFetched: false,
      itemCount: 3,
      children: <li>old</li>,
    })
    act(() => {
      vi.advanceTimersByTime(120)
    })
    expect(host.querySelector('[data-testid="search-results-empty"]')).toBeNull()
    expect(host.querySelector('[data-testid="search-results-list"]')?.textContent).toContain('old')
  })
})
