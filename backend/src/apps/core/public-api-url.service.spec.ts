import { quickTunnelBlockReason } from './public-api-url.util'

describe('quickTunnelBlockReason', () => {
  it('refuse *.trycloudflare.com sans allow', () => {
    expect(quickTunnelBlockReason('https://foo.trycloudflare.com', false)).toMatch(/trycloudflare/)
  })

  it('autorise trycloudflare si allow', () => {
    expect(quickTunnelBlockReason('https://foo.trycloudflare.com', true)).toBeNull()
  })

  it('autorise named tunnel', () => {
    expect(quickTunnelBlockReason('https://api-dev.afterlead.io', false)).toBeNull()
  })
})
