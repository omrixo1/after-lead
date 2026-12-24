/// <reference types="node" />
import { spawnSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const fixture = path.join(root, 'merchant-app/src/native-confirm-fixture.tsx')

describe('native dialog lint rule', () => {
  it('fails on a native window.confirm', () => {
    writeFileSync(fixture, 'export function ask() {\n  return window.confirm("Cancel?")\n}\n')
    try {
      const result = spawnSync(
        'npx',
        ['eslint', '-c', 'eslint.guardrails.config.mjs', '--no-error-on-unmatched-pattern', fixture],
        { cwd: root, encoding: 'utf8' },
      )
      const out = `${result.stdout}\n${result.stderr}`
      expect(result.status, out).not.toBe(0)
      expect(out).toMatch(/confirm/)
    } finally {
      rmSync(fixture, { force: true })
    }
  })
})
