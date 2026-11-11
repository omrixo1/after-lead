import type { MessageKey } from '@/lib/i18n'

type TFn = (key: MessageKey, vars?: Record<string, string | number>) => string
type Dict = Readonly<Record<string, string>>

/** Stored machine codes (e.g. `transfer→A-01`) mapped to a message key; groups fill `vars` in order. */
export type StoredTextAlias<K extends string> = { re: RegExp; key: K; vars?: string[] }

type Matcher<K extends string> = { key: K; re: RegExp; vars: string[] }

/**
 * Re-translates stored default texts (names, reasons) at display time: a stored value that
 * matches one of `keys` in any locale is rendered with `t(key, vars)`; anything else is returned unchanged.
 */
export function createStoredTextLocalizer<K extends string>(opts: {
  dicts: readonly Dict[]
  keys: readonly K[]
  varPattern: string
  aliases?: readonly StoredTextAlias<K>[]
  mapVar?: (value: string, t: TFn) => string
}): (value: string | null | undefined, t: TFn) => string {
  let matchers: Matcher<K>[] | null = null

  const build = (): Matcher<K>[] => {
    const out: Matcher<K>[] = []
    for (const dict of opts.dicts) {
      for (const key of opts.keys) {
        const vars: string[] = []
        const source = String(dict[key] ?? '')
          .split(/(\{\w+\})/)
          .map((part) => {
            const v = /^\{(\w+)\}$/.exec(part)
            if (!v) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            vars.push(v[1]!)
            return opts.varPattern
          })
          .join('')
        if (source) out.push({ key, re: new RegExp(`^${source}$`, 'iu'), vars })
      }
    }
    for (const alias of opts.aliases ?? []) out.push({ key: alias.key, re: alias.re, vars: alias.vars ?? [] })
    return out
  }

  return (value, t) => {
    const raw = (value ?? '').trim()
    if (!raw) return ''
    matchers ??= build()
    for (const m of matchers) {
      const hit = m.re.exec(raw)
      if (!hit) continue
      const vars = Object.fromEntries(
        m.vars.map((v, i) => {
          const captured = hit[i + 1] ?? ''
          return [v, opts.mapVar ? opts.mapVar(captured, t) : captured]
        }),
      )
      return t(m.key as MessageKey, vars)
    }
    return raw
  }
}
