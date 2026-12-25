/**
 * Smoke: production Nest build must redirect GET /auth/google to Google OAuth
 * (302 → accounts.google.com), never 500 from a broken passport import.
 *
 * Opt-in only (`RUN_GOOGLE_AUTH_PROD_SMOKE=1`). Jest now always sets dummy
 * Google OAuth keys so Nest can boot on CI; those placeholders must not spawn
 * `dist/main.js` (NODE_ENV=production would load backend/.env).
 */
import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as path from 'node:path'

const ROOT = path.join(__dirname, '../..')
const DIST_MAIN = path.join(ROOT, 'dist/main.js')

function hasGoogleEnv(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_CALLBACK_URL?.trim(),
  )
}

function get(url: string): Promise<{
  status: number
  location: string | null
  body: string
}> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 8000 }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        resolve({
          status: res.statusCode ?? 0,
          location: res.headers.location ?? null,
          body: Buffer.concat(chunks).toString('utf8'),
        })
      })
    })
    req.on('error', reject)
  })
}

describe('GET /auth/google (production dist)', () => {
  const run = process.env.RUN_GOOGLE_AUTH_PROD_SMOKE === '1'

  ;(run ? it : it.skip)(
    'responds 302 to accounts.google.com (not 500)',
    async () => {
      expect(fs.existsSync(DIST_MAIN)).toBe(true)
      expect(hasGoogleEnv()).toBe(true)

      const port = String(5100 + Math.floor(Math.random() * 400))
      const child = spawn(process.execPath, [DIST_MAIN], {
        cwd: ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: port,
          RUN_MIGRATIONS: 'false',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      let stderr = ''
      child.stderr?.on('data', (d) => {
        stderr += String(d)
      })

      try {
        let healthy = false
        for (let i = 0; i < 40; i++) {
          try {
            const h = await get(`http://127.0.0.1:${port}/health`)
            if (h.status === 200) {
              healthy = true
              break
            }
          } catch {
            /* boot */
          }
          await new Promise((r) => setTimeout(r, 500))
        }
        expect(healthy).toBe(true)

        const res = await get(`http://127.0.0.1:${port}/auth/google`)
        expect(res.status).toBeGreaterThanOrEqual(300)
        expect(res.status).toBeLessThan(400)
        expect(res.status).not.toBe(500)
        expect(res.location).toBeTruthy()
        expect(String(res.location)).toMatch(/accounts\.google\.com/i)
        expect(res.body).not.toMatch(/passport\.authenticate is not a function/)
        expect(res.body).not.toMatch(/"detail"\s*:/)
      } finally {
        child.kill('SIGTERM')
        await new Promise<void>((resolve) => {
          child.once('exit', () => resolve())
          setTimeout(() => {
            child.kill('SIGKILL')
            resolve()
          }, 3000)
        })
        if (stderr.includes('passport.authenticate is not a function')) {
          throw new Error(stderr)
        }
      }
    },
    60_000,
  )
})
