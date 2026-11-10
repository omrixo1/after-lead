/**
 * Build ESM + CJS dans `dist-staging/`, puis synchronise vers `dist/` fichier par fichier
 * (écriture atomique, uniquement si le contenu change). `dist/` n’est jamais vidé :
 * un `npm run dev:api` en cours (qui charge dist/cjs) survit à `npm run verify`.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const staging = path.join(pkgRoot, 'dist-staging')
const dist = path.join(pkgRoot, 'dist')
const tsc = createRequire(path.join(pkgRoot, 'package.json')).resolve('typescript/bin/tsc')

fs.rmSync(staging, { recursive: true, force: true })
for (const [config, out] of [
  ['tsconfig.esm.json', 'esm'],
  ['tsconfig.cjs.json', 'cjs'],
]) {
  execFileSync(process.execPath, [tsc, '-p', config, '--outDir', path.join(staging, out)], {
    cwd: pkgRoot,
    stdio: 'inherit',
  })
}
fs.writeFileSync(path.join(staging, 'cjs', 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2) + '\n')

function listFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name)
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full)]
  })
}

let written = 0
let removed = 0
const fresh = new Set(listFiles(staging))
for (const rel of fresh) {
  const next = fs.readFileSync(path.join(staging, rel))
  const target = path.join(dist, rel)
  if (fs.existsSync(target) && fs.readFileSync(target).equals(next)) continue
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const tmp = `${target}.${process.pid}.tmp`
  fs.writeFileSync(tmp, next)
  fs.renameSync(tmp, target)
  written++
}
for (const rel of listFiles(dist)) {
  if (fresh.has(rel)) continue
  fs.rmSync(path.join(dist, rel))
  removed++
}
fs.rmSync(staging, { recursive: true, force: true })
console.log(`[shared] dist synced: ${written} written, ${removed} removed, ${fresh.size - written} unchanged`)
