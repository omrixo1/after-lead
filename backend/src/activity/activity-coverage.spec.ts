import 'reflect-metadata'

import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants'
import { RequestMethod } from '@nestjs/common'

import { LOGS_ACTIVITY_KEY, SKIP_ACTIVITY_KEY } from './logs-activity.decorator'

/**
 * Couverture : chaque handler HTTP mutant doit être marqué @LogsActivity()
 * ou @SkipActivityLog(). On part d’une allowlist de modules déjà audités /
 * exemptés ; étendre au fur et à mesure.
 *
 * Controllers importés ici = surface vérifiée. Ajouter un controller = le
 * marquer correctement sinon ce test échoue.
 */
import { ActivityController } from './activity.controller'

const MUTATING = new Set([
  RequestMethod.POST,
  RequestMethod.PUT,
  RequestMethod.PATCH,
  RequestMethod.DELETE,
])

const CONTROLLERS: Array<new (...args: never[]) => unknown> = [ActivityController]

function handlersOf(Controller: new (...args: never[]) => unknown) {
  const proto = Controller.prototype as object
  const names = Object.getOwnPropertyNames(proto).filter((n) => n !== 'constructor')
  const out: Array<{ name: string; method: RequestMethod; path: string }> = []
  for (const name of names) {
    const method = Reflect.getMetadata(METHOD_METADATA, proto[name as keyof typeof proto])
    if (method === undefined) continue
    if (!MUTATING.has(method)) continue
    const path = Reflect.getMetadata(PATH_METADATA, proto[name as keyof typeof proto]) ?? ''
    out.push({ name, method, path: String(path) })
  }
  return out
}

describe('activity coverage — mutating routes', () => {
  it('chaque route mutante des controllers suivis a LogsActivity ou SkipActivityLog', () => {
    const missing: string[] = []
    for (const C of CONTROLLERS) {
      const base = Reflect.getMetadata(PATH_METADATA, C) ?? ''
      for (const h of handlersOf(C)) {
        const fn = C.prototype[h.name as keyof typeof C.prototype]
        const logged = Reflect.getMetadata(LOGS_ACTIVITY_KEY, fn)
        const skipped = Reflect.getMetadata(SKIP_ACTIVITY_KEY, fn)
        if (!logged && !skipped) {
          missing.push(`${C.name}.${h.name} ${RequestMethod[h.method]} /${base}/${h.path}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})
