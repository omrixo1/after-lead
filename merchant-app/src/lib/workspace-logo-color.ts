/** Stable HSL background for workspace initial avatars (mirrors backend). */
export function stableLogoColor(seed: string): string {
  let h = 0
  const s = seed.trim() || '?'
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  const hue = h % 360
  return `hsl(${hue} 42% 42%)`
}
