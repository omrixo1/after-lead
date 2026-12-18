/** Merchant owner password set by a platform admin: min 10, ≥1 letter, ≥1 digit. */
export function assertOwnerPassword(password: string, email?: string): void {
  const value = password ?? ''
  if (value.length < 10) {
    throw new Error('Le mot de passe doit contenir au moins 10 caractères.')
  }
  if (value.length > 128) {
    throw new Error('Le mot de passe est trop long.')
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    throw new Error('Le mot de passe doit contenir au moins une lettre et un chiffre.')
  }
  const mail = email?.toLowerCase().trim()
  if (mail && (value.toLowerCase() === mail || value.toLowerCase() === mail.split('@')[0])) {
    throw new Error('Le mot de passe ne peut pas reprendre l’email.')
  }
}
