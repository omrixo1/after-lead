import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
/** Source unique : symbole carré (pas le viewBox paysage RealFaviconGenerator). */
const sourceSvg = readFileSync(join(root, 'public/favicon.svg'))
const outDir = join(root, 'public/favicons')

/** Marge transparente — évite l’étirement visuel dans le cercle Google / maskable. */
const PADDING_RATIO = 0.1

async function renderSquarePng(size) {
  const pad = Math.max(1, Math.round(size * PADDING_RATIO))
  const inner = size - pad * 2
  const transparent = { r: 0, g: 0, b: 0, alpha: 0 }

  return sharp(sourceSvg)
    .resize(inner, inner, { fit: 'contain', background: transparent })
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      background: transparent,
    })
    .png()
}

const targets = [
  ['favicon-16x16.png', 16],
  ['favicon-32x32.png', 32],
  ['favicon-48x48.png', 48],
  ['favicon-96x96.png', 96],
  ['apple-touch-icon.png', 180],
  ['web-app-manifest-192x192.png', 192],
  ['web-app-manifest-512x512.png', 512],
  ['android-chrome-192x192.png', 192],
  ['android-chrome-512x512.png', 512],
]

for (const [name, size] of targets) {
  const buf = await renderSquarePng(size)
  await buf.toFile(join(outDir, name))
}

writeFileSync(join(outDir, 'favicon.svg'), sourceSvg)

const favicon16 = await renderSquarePng(16)
const favicon32 = await renderSquarePng(32)
const favicon48 = await renderSquarePng(48)
const { default: pngToIco } = await import('png-to-ico')
const ico = await pngToIco([
  await favicon16.toBuffer(),
  await favicon32.toBuffer(),
  await favicon48.toBuffer(),
])
writeFileSync(join(outDir, 'favicon.ico'), ico)

console.log('Favicons carrés régénérés (contain + marge) dans public/favicons/')
