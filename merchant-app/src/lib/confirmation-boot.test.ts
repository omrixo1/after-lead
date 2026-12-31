import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(async (path: string) => path),
  ApiError: class ApiError extends Error {
    status = 0
  },
}))

import { apiFetch } from '@/lib/api'
import { fetchConfirmationBoot, fetchConfirmationNext } from './confirmation-api'

describe('confirmation deep link', () => {
  it('passes ?order= so Appeler opens that card, boot is one round trip', async () => {
    await fetchConfirmationNext('tok', 'ord-9')
    await fetchConfirmationBoot('tok', 'ord-9')
    expect(apiFetch).toHaveBeenCalledWith('/confirmation/next?order=ord-9', {
      token: 'tok',
      skipCircuit: true,
    })
    expect(apiFetch).toHaveBeenCalledWith('/confirmation/boot?order=ord-9', {
      token: 'tok',
      skipCircuit: true,
    })
    await fetchConfirmationNext('tok')
    expect(apiFetch).toHaveBeenCalledWith('/confirmation/next', { token: 'tok', skipCircuit: true })
  })
})
