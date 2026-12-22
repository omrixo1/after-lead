// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LogoImg } from '@/components/layout/logo-mark'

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

describe('LogoImg', () => {
  it('renders initials fallback when the image errors', async () => {
    act(() => {
      root.render(
        <LogoImg
          src="https://cdn.shopify.com/s/files/1/broken.png"
          fallback={<span>D</span>}
        />,
      )
    })
    const img = host.querySelector('img')
    expect(img).not.toBeNull()
    await act(async () => {
      img!.dispatchEvent(new Event('error'))
    })
    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toBe('D')
  })

  it('never mounts an img for a Shopify shop homepage URL', () => {
    act(() => {
      root.render(
        <LogoImg src="https://rdyxjm-b0.myshopify.com/" fallback={<span>D</span>} />,
      )
    })
    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toBe('D')
  })
})
