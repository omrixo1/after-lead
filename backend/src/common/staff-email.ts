import { randomBytes } from 'crypto'

/** Floor packers created from a dotation: no app access at all (status DISABLED). */
export const PACKER_EMAIL_DOMAIN = 'packer.staff.afterlead.local'
/** Employees created with a phone only: User.email is required, so they get a technical address that is never shown. */
export const EMPLOYEE_EMAIL_DOMAIN = 'employee.afterlead.local'

export function isPackerPlaceholderEmail(email: string | null | undefined): boolean {
  return Boolean(email) && email!.toLowerCase().endsWith(`@${PACKER_EMAIL_DOMAIN}`)
}

/** Technical e-mail (packer or phone-only employee): never display it, never accept it at login. */
export function isPlaceholderEmail(email: string | null | undefined): boolean {
  const e = (email ?? '').toLowerCase()
  return e.endsWith(`@${PACKER_EMAIL_DOMAIN}`) || e.endsWith(`@${EMPLOYEE_EMAIL_DOMAIN}`)
}

export function makeEmployeeEmail(): string {
  return `emp.${randomBytes(8).toString('hex')}@${EMPLOYEE_EMAIL_DOMAIN}`
}

/** What the UI may show: the real address, or null for technical ones. */
export function publicEmail(email: string | null | undefined): string | null {
  return email && !isPlaceholderEmail(email) ? email : null
}
