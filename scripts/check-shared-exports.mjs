#!/usr/bin/env node
/**
 * Vérifie que chaque symbole importé depuis `@afterlead/shared` par les apps
 * web (merchant-app, admin-dashboard) existe dans le build ESM.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const apps = ['merchant-app/src', 'admin-dashboard/src']
const importRe =
  /(?:import|export)\s*(type\s+)?(?:\{([^}]+)\}|(\*\s+as\s+\w+)|(\w+))\s*from\s*['"]@afterlead\/shared['"]/gs

function collectImportedNames(dir) {
  const names = new Set()
  const stack = [path.join(root, dir)]
  while (stack.length) {
    const cur = stack.pop()
    let entries
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true })
    } catch {
      continue
    }
    for (const e of entries) {
      const full = path.join(cur, e.name)
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === 'dist') continue
        stack.push(full)
        continue
      }
      if (!/\.(ts|tsx|js|jsx)$/.test(e.name)) continue
      const src = fs.readFileSync(full, 'utf8')
      for (const m of src.matchAll(importRe)) {
        // Type-only imports are erased at build time: nothing to resolve at runtime.
        if (m[1]) continue
        if (m[2]) {
          for (const part of m[2].split(',')) {
            const trimmed = part.trim()
            if (/^type\s/.test(trimmed)) continue
            const cleaned = trimmed.split(/\s+as\s+/)[0].trim()
            if (cleaned) names.add(cleaned)
          }
        } else if (m[4]) {
          names.add('default')
        }
      }
    }
  }
  return names
}

const esmIndex = path.join(root, 'packages/shared/dist/esm/index.js')
if (!fs.existsSync(esmIndex)) {
  console.error('ERREUR : packages/shared/dist/esm manquant — lancer npm run build:shared')
  process.exit(1)
}

const mod = await import(pathToFileURL(esmIndex).href)
const exported = new Set(Object.keys(mod))

// Aussi vérifier le require CJS (Nest).
const require = createRequire(import.meta.url)
let cjs
try {
  cjs = require(path.join(root, 'packages/shared/dist/cjs/index.js'))
} catch (err) {
  console.error('ERREUR : require CJS @afterlead/shared a échoué:', err.message)
  process.exit(1)
}
for (const k of Object.keys(cjs)) {
  if (!exported.has(k) && k !== '__esModule' && k !== 'default') {
    console.warn(`Avertissement : symbole CJS sans ESM : ${k}`)
  }
}

const needed = new Set()
for (const app of apps) {
  for (const n of collectImportedNames(app)) needed.add(n)
}

const missing = [...needed].filter((n) => n !== 'default' && !exported.has(n))
if (missing.length) {
  console.error('ERREUR : exports @afterlead/shared manquants pour les apps web:')
  for (const m of missing.sort()) console.error(`  - ${m}`)
  process.exit(1)
}

console.log(
  `OK : ${needed.size} symbole(s) web résolus dans ESM (${exported.size} exports) + CJS require OK`,
)
