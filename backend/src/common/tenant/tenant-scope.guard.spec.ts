/**
 * CI guard: every Prisma query that scans a tenant-scoped model must mention `tenantId`.
 *
 * Static scan (TypeScript AST) of backend/src. A "tenant-scoped model" is any model in
 * schema.prisma with a `tenantId` field. For the filter-based operations below we require the
 * query (its `where`, or — when the filter is built elsewhere — the enclosing function) to
 * reference `tenantId`. Legitimate cross-tenant access (jobs, platform admin, auth lookups)
 * opts out with a `// tenant-scope-ignore: <reason>` comment on the line above the call.
 *
 * Ratchet: existing violations live in tenant-scope-baseline.json. New ones fail the suite;
 * entries that were fixed must be removed (run with UPDATE_TENANT_SCOPE_BASELINE=1 to rewrite).
 *
 * This is a safety net, not a proof — raw SQL ($queryRaw) is out of scope, and unique-id
 * lookups (findUnique/update/delete by id) are covered by the ownership checks in services.
 */
import * as fs from 'fs'
import * as path from 'path'

import * as ts from 'typescript'

const SRC = path.resolve(__dirname, '../..')
const SCHEMA = path.resolve(SRC, '../prisma/schema.prisma')
const BASELINE = path.resolve(__dirname, 'tenant-scope-baseline.json')

/** Operations that select/modify rows by filter (a missing tenantId leaks across tenants). */
const FILTER_OPS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'updateMany',
  'deleteMany',
])

function tenantScopedModels(): Set<string> {
  const schema = fs.readFileSync(SCHEMA, 'utf8')
  const out = new Set<string>()
  const re = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm
  for (let m = re.exec(schema); m; m = re.exec(schema)) {
    // AuthSession.tenantId pins the workspace for refresh/me — lookups are by sid / userId /
    // refresh hash, not tenant-scoped data isolation.
    if (m[1] === 'AuthSession') continue
    if (/^\s+tenantId\s+String\b/m.test(m[2])) out.add(m[1].charAt(0).toLowerCase() + m[1].slice(1))
  }
  return out
}

function listSources(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'generated') continue
      listSources(full, acc)
    } else if (
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.spec.ts') &&
      !entry.name.endsWith('.fake-spec.ts') &&
      !entry.name.endsWith('.d.ts')
    ) {
      acc.push(full)
    }
  }
  return acc
}

function enclosingFunction(node: ts.Node): ts.Node {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (
      ts.isFunctionDeclaration(cur) ||
      ts.isMethodDeclaration(cur) ||
      ts.isArrowFunction(cur) ||
      ts.isFunctionExpression(cur)
    ) {
      // Prefer the outermost named method so helper closures inherit the method's tenantId.
      let outer: ts.Node = cur
      let p: ts.Node | undefined = cur.parent
      while (p) {
        if (ts.isMethodDeclaration(p) || ts.isFunctionDeclaration(p)) outer = p
        p = p.parent
      }
      return outer
    }
    cur = cur.parent
  }
  return node.getSourceFile()
}

function hasIgnoreComment(sf: ts.SourceFile, node: ts.Node): boolean {
  const text = sf.getFullText()
  const start = node.getStart(sf)
  const lineStart = text.lastIndexOf('\n', start - 1) + 1
  const before = text.slice(0, lineStart).split('\n')
  // Look at up to 3 preceding lines (multi-line expressions put the comment above the statement).
  for (let i = before.length - 2; i >= Math.max(0, before.length - 4); i--) {
    if (/tenant-scope-ignore:\s*\S/.test(before[i] ?? '')) return true
    if ((before[i] ?? '').trim() && !(before[i] ?? '').trim().startsWith('//') && i < before.length - 2) break
  }
  const lineEnd = text.indexOf('\n', start)
  return /tenant-scope-ignore:\s*\S/.test(text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd))
}

type Finding = { key: string; file: string; line: number; model: string; op: string }

function scan(): Finding[] {
  const models = tenantScopedModels()
  const findings: Finding[] = []
  for (const file of listSources(SRC)) {
    const rel = path.relative(SRC, file).split(path.sep).join('/')
    const text = fs.readFileSync(file, 'utf8')
    if (!/\.(findMany|findFirst|findFirstOrThrow|count|aggregate|groupBy|updateMany|deleteMany)\(/.test(text)) continue
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const op = node.expression.name.text
        const target = node.expression.expression
        if (FILTER_OPS.has(op) && ts.isPropertyAccessExpression(target) && models.has(target.name.text)) {
          const model = target.name.text
          const arg = node.arguments[0]
          const argText = arg ? arg.getText(sf) : ''
          let ok = /\btenantId\b/.test(argText)
          if (!ok) {
            // Filter built elsewhere (variable / helper): accept when the enclosing method mentions tenantId.
            const dynamic =
              !arg ||
              !ts.isObjectLiteralExpression(arg) ||
              /\.\.\.[A-Za-z_]/.test(argText) ||
              /\bwhere\s*[,}]|\bwhere:\s*[A-Za-z_]\w*\s*[,}]/.test(argText)
            if (dynamic) ok = /\btenantId\b/.test(enclosingFunction(node).getText(sf))
          }
          if (!ok && !hasIgnoreComment(sf, node)) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
            findings.push({ key: `${rel}::${model}.${op}`, file: rel, line: line + 1, model, op })
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return findings
}

function countByKey(findings: Finding[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of findings) out[f.key] = (out[f.key] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)))
}

describe('tenant scoping guard (static)', () => {
  const findings = scan()
  const counts = countByKey(findings)

  it('knows the tenant-scoped models', () => {
    const models = tenantScopedModels()
    for (const m of ['order', 'boutique', 'warehouse', 'financeExpense', 'membershipStoreAccess']) {
      expect(models.has(m)).toBe(true)
    }
  })

  it('no new tenant-scoped query without tenantId (add `// tenant-scope-ignore: reason` if cross-tenant on purpose)', () => {
    if (process.env.UPDATE_TENANT_SCOPE_BASELINE === '1') {
      fs.writeFileSync(BASELINE, `${JSON.stringify(counts, null, 2)}\n`)
      return
    }
    const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Record<string, number>
    const added = Object.entries(counts)
      .filter(([key, n]) => n > (baseline[key] ?? 0))
      .map(([key, n]) => {
        const lines = findings.filter((f) => f.key === key).map((f) => f.line)
        return `${key} (${n} found, ${baseline[key] ?? 0} allowed) at line(s) ${lines.join(', ')}`
      })
    expect(added).toEqual([])
  })

  it('baseline only shrinks: remove entries that were fixed', () => {
    if (process.env.UPDATE_TENANT_SCOPE_BASELINE === '1') return
    const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Record<string, number>
    const stale = Object.entries(baseline)
      .filter(([key, n]) => (counts[key] ?? 0) < n)
      .map(([key, n]) => `${key}: baseline ${n}, now ${counts[key] ?? 0}`)
    expect(stale).toEqual([])
  })
})
