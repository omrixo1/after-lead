/**
 * Guards against regression: namespace import of passport + esModuleInterop
 * drops Authenticator.prototype methods in compiled CommonJS.
 */
describe('passport default import', () => {
  it('exposes authenticate as a function (default import)', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const passport = require('passport')
    const instance = passport.default ?? passport
    expect(typeof instance.authenticate).toBe('function')
  })

  it('namespace import loses authenticate under esModuleInterop shape', () => {
    // Simulate compiled `import * as passport` / __importStar behavior:
    // only own enumerable props are copied — methods on the prototype vanish.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('passport')
    const star: Record<string, unknown> = {}
    for (const key of Object.keys(mod)) {
      star[key] = mod[key]
    }
    // Own keys of the Authenticator instance are typically empty / non-method
    expect(typeof (star as { authenticate?: unknown }).authenticate).not.toBe(
      'function',
    )
  })
})
