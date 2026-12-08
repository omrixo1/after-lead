// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BugReportNavButton } from '@/components/bug-report/BugReportNavButton'
import { useBugReport } from '@/components/bug-report/bug-report-context'
import { SidebarStateProvider } from '@/components/layout/shell-frame'
import { TooltipProvider } from '@/components/ui/tooltip'

const BUG_EVENT = 'afterlead:open-bug-report'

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

describe('useBugReport without provider', () => {
  it('does not throw and dispatches the open event', () => {
    const seen: unknown[] = []
    const onOpen = (e: Event) => {
      seen.push((e as CustomEvent).detail)
    }
    window.addEventListener(BUG_EVENT, onOpen)

    function Probe() {
      const { openBugReport } = useBugReport()
      return (
        <button type="button" onClick={() => openBugReport({ prefillsDescription: 'x' })}>
          open
        </button>
      )
    }

    expect(() => {
      act(() => {
        root.render(<Probe />)
      })
    }).not.toThrow()

    act(() => {
      host.querySelector('button')?.click()
    })
    expect(seen).toEqual([{ prefillsDescription: 'x' }])
    window.removeEventListener(BUG_EVENT, onOpen)
  })

  it('renders BugReportNavButton without a provider (shell crash regression)', () => {
    expect(() => {
      act(() => {
        root.render(
          <TooltipProvider>
            <SidebarStateProvider value={{ collapsed: false, toggle: () => undefined }}>
              <BugReportNavButton />
            </SidebarStateProvider>
          </TooltipProvider>,
        )
      })
    }).not.toThrow()
    expect(host.querySelector('button')).not.toBeNull()
    expect(host.textContent ?? '').not.toMatch(/useBugReport outside provider/)
  })

  it.each([false, true])('is a 36px chrome button that opens the bug dialog (collapsed=%s)', (collapsed) => {
    const seen: unknown[] = []
    const onOpen = (e: Event) => seen.push((e as CustomEvent).detail)
    window.addEventListener(BUG_EVENT, onOpen)
    act(() => {
      root.render(
        <TooltipProvider>
          <SidebarStateProvider value={{ collapsed, toggle: () => undefined }}>
            <BugReportNavButton />
          </SidebarStateProvider>
        </TooltipProvider>,
      )
    })
    const btn = host.querySelector<HTMLButtonElement>('[data-testid="bug-report-nav-button"]')!
    expect(btn.className).toContain('size-[36px]')
    expect(btn.className).toContain('rounded-[12px]')
    expect(btn.className).toContain('bg-white/[0.11]')
    expect(btn.className).toContain('text-[#a6a6a6]')
    expect(btn.className).toContain('hover:bg-white/[0.14]')
    act(() => btn.click())
    expect(seen).toHaveLength(1)
    window.removeEventListener(BUG_EVENT, onOpen)
  })
})
