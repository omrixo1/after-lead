import { existsSync } from 'fs'
import { join } from 'path'

import {
  intentLibraryCandidatePaths,
  isIntentLibraryAvailable,
  loadIntentLibrary,
  resetIntentLibraryCache,
  validateIntentLibrary,
} from './intents.library'

describe('Intent library loader', () => {
  afterEach(() => {
    resetIntentLibraryCache()
  })

  it('loads and validates the library from disk', () => {
    const lib = loadIntentLibrary()
    expect(lib).not.toBeNull()
    expect(validateIntentLibrary(lib)).toBe(true)
    expect(isIntentLibraryAvailable()).toBe(true)
    expect(lib!.intents.length).toBeGreaterThan(20)
  })

  it('includes dist path among candidates (built asset)', () => {
    const paths = intentLibraryCandidatePaths(
      join(process.cwd(), 'dist', 'ai', 'intents'),
      process.cwd(),
    )
    expect(paths.some((p) => p.includes(`${join('dist', 'ai', 'intents')}`))).toBe(
      true,
    )
    // After nest build + copy script, file should exist here in CI/dev.
    const distFile = join(
      process.cwd(),
      'dist',
      'ai',
      'intents',
      'afterlead-ai-intents.json',
    )
    if (existsSync(distFile)) {
      expect(existsSync(distFile)).toBe(true)
    } else {
      // Soft assertion when tests run without prior build — src fallback still works
      expect(
        existsSync(
          join(process.cwd(), 'src', 'ai', 'intents', 'afterlead-ai-intents.json'),
        ),
      ).toBe(true)
    }
  })

  it('soft-fails when no candidate exists (assistant can still use LLM)', () => {
    resetIntentLibraryCache()
    const fs = require('fs') as typeof import('fs')
    const existsSpy = jest.spyOn(fs, 'existsSync').mockReturnValue(false)
    const readSpy = jest.spyOn(fs, 'readFileSync').mockImplementation(() => {
      throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
    })
    const lib = loadIntentLibrary()
    expect(lib).toBeNull()
    expect(isIntentLibraryAvailable()).toBe(false)
    existsSpy.mockRestore()
    readSpy.mockRestore()
  })

  it('rejects invalid schema', () => {
    expect(validateIntentLibrary({})).toBe(false)
    expect(validateIntentLibrary({ intents: [] })).toBe(false)
    expect(
      validateIntentLibrary({
        conventions: { match_threshold: 0.82 },
        fallback: {},
        intents: [{ id: 'x', type: 'static', patterns: { fr: ['a'] } }],
      }),
    ).toBe(true)
  })
})
