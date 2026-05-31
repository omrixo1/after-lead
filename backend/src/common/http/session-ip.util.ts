/** Clé stable pour regrouper les sessions (local / IPv4 / IPv6). */
export function normalizeSessionIp(ip: string | null | undefined): string {
  if (!ip?.trim()) return '__local__'
  let t = ip.trim().toLowerCase()
  if (t === '::1' || t === '127.0.0.1' || t === '::ffff:127.0.0.1') return '__local__'
  if (t.startsWith('::ffff:')) {
    const v4 = t.slice('::ffff:'.length)
    if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return v4
  }
  return t
}
