// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { generatePassword, GrantAccessDialog, ResetPasswordDialog } from '@/pages/settings/employee-access'
import type { SettingsUserRow } from '@/lib/team-api'

const api = vi.hoisted(() => ({
  reset: vi.fn(),
  grant: vi.fn(),
}))

vi.mock('@/auth/auth-context', () => ({ useAuth: () => ({ token: 't' }) }))
vi.mock('@/lib/i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/lib/team-api', () => ({
  resetMemberPassword: api.reset,
  grantMemberAccess: api.grant,
}))

const packer = {
  id: 'm1',
  role: 'PREPARATEUR',
  user: { id: 'u1', fullName: 'Ahmed', email: null, phone: '+21620123456', hasAppAccess: false },
} as unknown as SettingsUserRow

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  api.reset.mockReset()
  api.grant.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  document.body.innerHTML = ''
})

function byText(text: string) {
  return Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes(text))
}

describe('generatePassword', () => {
  it('builds readable passwords with lower, upper and digit', () => {
    for (let i = 0; i < 50; i += 1) {
      const pw = generatePassword()
      expect(pw).toHaveLength(12)
      expect(pw).toMatch(/[a-z]/)
      expect(pw).toMatch(/[A-Z]/)
      expect(pw).toMatch(/\d/)
      expect(pw).not.toMatch(/[0OlI1]/)
    }
    expect(new Set(Array.from({ length: 20 }, () => generatePassword())).size).toBe(20)
  })
})

describe('GrantAccessDialog (floor packer → employee)', () => {
  it('prefills the phone, needs a password, then calls grant with mustChange ON by default', async () => {
    api.grant.mockResolvedValue({ ok: true })
    const onDone = vi.fn()
    act(() => {
      root.render(<GrantAccessDialog member={packer} onClose={() => {}} onDone={onDone} />)
    })
    const phone = document.body.querySelector('input[type="tel"]') as HTMLInputElement
    expect(phone.value).toBe('+21620123456')
    const submit = byText('settings.employee.grantAction') as HTMLButtonElement
    expect(submit.disabled).toBe(true)

    act(() => byText('settings.employee.generate')!.click())
    expect(submit.disabled).toBe(false)
    await act(async () => submit.click())
    expect(api.grant).toHaveBeenCalledTimes(1)
    const [, id, body] = api.grant.mock.calls[0]
    expect(id).toBe('m1')
    expect(body.phone).toBe('+21620123456')
    expect(body.password).toHaveLength(12)
    expect(body.mustChangePassword).toBe(true)
    expect(body.email).toBeUndefined()
    expect(onDone).toHaveBeenCalled()
  })
})

describe('ResetPasswordDialog', () => {
  it('shows the generated password once when none is chosen', async () => {
    api.reset.mockResolvedValue({ ok: true, temporaryPassword: 'Tmp-Pass-123' })
    act(() => {
      root.render(<ResetPasswordDialog member={packer} onClose={() => {}} onDone={() => {}} />)
    })
    await act(async () => byText('settings.employee.resetAction')!.click())
    expect(api.reset).toHaveBeenCalledWith('t', 'm1', { mustChangePassword: true })
    expect(document.body.textContent).toContain('Tmp-Pass-123')
  })

  it('does not echo a chosen password back', async () => {
    api.reset.mockResolvedValue({ ok: true })
    act(() => {
      root.render(<ResetPasswordDialog member={packer} onClose={() => {}} onDone={() => {}} />)
    })
    act(() => byText('settings.employee.generate')!.click())
    await act(async () => byText('settings.employee.resetAction')!.click())
    const body = api.reset.mock.calls[0][2]
    expect(body.password).toHaveLength(12)
    expect(document.body.textContent).toContain('settings.employee.resetDoneChosen')
    expect(document.body.textContent).not.toContain(body.password)
  })
})
