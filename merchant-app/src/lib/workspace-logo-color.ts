/**
 * Stable HSL background for workspace initial avatars (mirrors backend).
 * `lightness` 32 keeps white initials ≥ 4.9:1 on every hue (default 42 is decorative only).
 */
/**
 * Soft diagonal gradient of the same hue (140°, lighter → darker). Both stops keep a white initial
 * ≥ 4.9:1 on every hue (lightness 32 % is the limit), so the mark stays readable in light and dark.
 */
export function stableLogoGradient(seed: string): string {
  return `linear-gradient(140deg, ${stableLogoColor(seed, 32)}, ${stableLogoColor(seed, 24)})`
}

export function stableLogoColor(seed: string, lightness = 42): string {
  let h = 0
  const s = seed.trim() || '?'
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  const hue = h % 360
  return `hsl(${hue} 42% ${lightness}%)`
}
