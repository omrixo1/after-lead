import { createWedgeBuffer } from '../wedge'

describe('keyboard wedge buffer', () => {
  it('flushes on Enter', () => {
    const b = createWedgeBuffer()
    expect(b.onText('A')).toBeNull()
    expect(b.onText('A-01')).toBeNull()
    expect(b.onText('A-01-02\n')).toBe('A-01-02')
    expect(b.pending).toBe('')
  })

  it('flushes on idle when the scanner sends no suffix', () => {
    const b = createWedgeBuffer()
    b.onText('4006381333931')
    expect(b.onIdle()).toBe('4006381333931')
    expect(b.onIdle()).toBeNull()
  })

  it('ignores reads shorter than the minimum', () => {
    const b = createWedgeBuffer(3)
    expect(b.onText('ab\r')).toBeNull()
    b.onText('x')
    expect(b.onIdle()).toBeNull()
  })
})
