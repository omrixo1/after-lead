const COMMON_PASSWORDS = new Set([
  'password',
  'password123',
  'admin123',
  'azerty123',
  'qwerty123',
  'changeme123',
])

/** Mot de passe plateforme : 12 caractères, casse, chiffre et symbole. */
export function assertStrongPassword(password: string, email?: string): void {
  const value = password ?? ''
  if (value.length < 12) {
    throw new Error('Le mot de passe doit contenir au moins 12 caractères.')
  }
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value) || !/[^A-Za-z0-9]/.test(value)) {
    throw new Error('Le mot de passe doit contenir une minuscule, une majuscule, un chiffre et un symbole.')
  }
  const normalized = value.toLowerCase()
  if (COMMON_PASSWORDS.has(normalized) || COMMON_PASSWORDS.has(value)) {
    throw new Error('Ce mot de passe est trop courant.')
  }
  const mail = email?.toLowerCase().trim()
  if (mail && (normalized === mail || normalized === mail.split('@')[0])) {
    throw new Error('Le mot de passe ne peut pas reprendre l’email.')
  }
}
