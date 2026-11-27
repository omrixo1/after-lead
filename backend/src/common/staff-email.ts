/**
 * Before User.email became nullable (migration 20261127100000_user_email_nullable), floor packers and phone-only
 * employees carried a technical address. The migration turns them into NULL; until it has run on a database this
 * keeps them out of every screen. Nothing generates such addresses any more.
 */
const LEGACY_TECHNICAL_DOMAINS = ['@packer.staff.afterlead.local', '@employee.afterlead.local']

/** What a screen may show: the real address, or null (none / legacy technical one). */
export function publicEmail(email: string | null | undefined): string | null {
  const value = (email ?? '').trim()
  if (!value) return null
  const lower = value.toLowerCase()
  return LEGACY_TECHNICAL_DOMAINS.some((domain) => lower.endsWith(domain)) ? null : value
}
