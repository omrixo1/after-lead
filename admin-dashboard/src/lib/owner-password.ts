const LOWER = 'abcdefghijkmnpqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGIT = '23456789'
const SYMBOL = '!@#$%^&*-_=+'

/** 16 chars: letters + digits + symbols; guaranteed classes. */
export function generateOwnerPassword(length = 16): string {
  const all = LOWER + UPPER + DIGIT + SYMBOL
  const pick = (set: string, byte: number) => set[byte % set.length]
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  const chars = Array.from(bytes, (b) => pick(all, b))
  const extra = new Uint8Array(4)
  crypto.getRandomValues(extra)
  chars[0] = pick(LOWER, extra[0])
  chars[1] = pick(UPPER, extra[1])
  chars[2] = pick(DIGIT, extra[2])
  chars[3] = pick(SYMBOL, extra[3])
  const rnd = new Uint32Array(chars.length)
  crypto.getRandomValues(rnd)
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = rnd[i] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

export function ownerPasswordOk(password: string): boolean {
  return password.length >= 10 && /[A-Za-z]/.test(password) && /\d/.test(password)
}

/** 0–3 strength score for the meter. */
export function ownerPasswordStrength(password: string): number {
  let score = 0
  if (password.length >= 10) score += 1
  if (/[A-Za-z]/.test(password) && /\d/.test(password)) score += 1
  if (password.length >= 14 || /[^A-Za-z0-9]/.test(password)) score += 1
  return score
}
