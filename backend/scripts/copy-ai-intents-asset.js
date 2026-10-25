#!/usr/bin/env node
/**
 * Ensures afterlead-ai-intents.json is present next to compiled intents modules.
 * Nest assets usually copy it; this is a safety net for CI / alternate compilers.
 */
const fs = require('fs')
const path = require('path')

const src = path.join(
  __dirname,
  '..',
  'src',
  'ai',
  'intents',
  'afterlead-ai-intents.json',
)
const destDir = path.join(__dirname, '..', 'dist', 'ai', 'intents')
const dest = path.join(destDir, 'afterlead-ai-intents.json')

if (!fs.existsSync(src)) {
  console.error('[copy-ai-intents-asset] missing source', src)
  process.exitCode = 1
  process.exit()
}
fs.mkdirSync(destDir, { recursive: true })
fs.copyFileSync(src, dest)
console.log('[copy-ai-intents-asset] ok →', dest)
