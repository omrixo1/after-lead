#!/usr/bin/env node
/**
 * Fail the backend build if ops CLI entrypoints were not emitted to dist/.
 * Ops scripts are not imported by main.ts — Nest/tsc must still compile them.
 */
'use strict'

const fs = require('fs')
const path = require('path')

const distDir = process.argv[2] || 'dist'
const distRoot = path.join(__dirname, '..', distDir, 'ops')
const required = [
  'shopify-webhooks-audit.js',
  'shopify-webhooks-repair.js',
  'load-ops-env.js',
]

if (!fs.existsSync(distRoot)) {
  console.error(`ERROR: missing ${distRoot}`)
  console.error(
    `src/ops/*.ts must be compiled into ${distDir}/ops (check tsconfig.build.json include).`,
  )
  process.exit(1)
}

const missing = required.filter((name) => !fs.existsSync(path.join(distRoot, name)))
if (missing.length) {
  console.error(`ERROR: ${distDir}/ops incomplete — missing: ${missing.join(', ')}`)
  console.error(`Present: ${fs.readdirSync(distRoot).join(', ') || '(empty)'}`)
  process.exit(1)
}

console.log(
  `[assert-ops-dist] ok → ${required.map((n) => path.join(distDir, 'ops', n)).join(', ')}`,
)
