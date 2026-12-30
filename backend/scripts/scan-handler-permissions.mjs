#!/usr/bin/env node
/**
 * Lists Nest controller handlers and whether they carry a permission decorator.
 * Class-level @RequirePermission / @Public / @OwnerOnly count for every handler.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SRC = join(ROOT, 'src')
const METHOD = /^\s*@(Get|Post|Patch|Put|Delete|Sse)\(/

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (name.endsWith('.controller.ts')) out.push(path)
  }
  return out
}

function flags(text) {
  return {
    permission: /@(RequirePermission|Permission)\(/.test(text),
    pub: /@Public\(/.test(text),
    owner: /@OwnerOnly\(/.test(text),
    roles: /@TenantRoles\(/.test(text),
    platform: /@PlatformRoles\(/.test(text),
  }
}

const rows = []
for (const file of walk(SRC)) {
  const lines = readFileSync(file, 'utf8').split('\n')
  const classIdx = lines.findIndex((line) => /^\s*export class /.test(line) || /^\s*class /.test(line))
  const classDecor = flags(lines.slice(0, Math.max(classIdx, 0)).join('\n'))
  for (let i = 0; i < lines.length; i++) {
    if (!METHOD.test(lines[i])) continue
    let start = i
    while (start > 0 && (lines[start - 1].trim().startsWith('@') || lines[start - 1].trim() === '' || lines[start - 1].trim().startsWith('//'))) {
      start -= 1
    }
    let end = i
    while (end + 1 < lines.length && (lines[end + 1].trim().startsWith('@') || lines[end + 1].trim() === '' || lines[end + 1].trim().startsWith('//'))) {
      end += 1
    }
    const methodFlags = flags(lines.slice(start, end + 1).join('\n'))
    const method = lines[i].match(METHOD)[1]
    const pathMatch = lines[i].match(/@(?:Get|Post|Patch|Put|Delete|Sse)\((?:'([^']*)'|"([^"]*)")?/)
    let handler = ''
    for (let j = i + 1; j < Math.min(lines.length, i + 12); j++) {
      const hm = lines[j].match(/^\s*(?:async\s+)?([A-Za-z0-9_]+)\s*\(/)
      if (hm) {
        handler = hm[1]
        break
      }
    }
    rows.push({
      file: relative(ROOT, file),
      line: i + 1,
      method,
      route: pathMatch?.[1] ?? pathMatch?.[2] ?? '',
      handler,
      permission: methodFlags.permission || classDecor.permission,
      pub: methodFlags.pub || classDecor.pub,
      owner: methodFlags.owner || classDecor.owner,
      roles: methodFlags.roles || classDecor.roles,
      platform: methodFlags.platform || classDecor.platform,
    })
  }
}

const missing = rows.filter((row) => !row.permission && !row.pub && !row.owner)
console.log(
  JSON.stringify(
    {
      total: rows.length,
      missing: missing.length,
      roleOnly: missing.filter((row) => row.roles && !row.platform).length,
      none: missing.filter((row) => !row.roles && !row.platform).length,
      platform: missing.filter((row) => row.platform).length,
    },
    null,
    2,
  ),
)
if (process.argv.includes('--list')) {
  for (const row of missing) {
    console.log(`${row.file}:${row.line}\t${row.method} ${row.route}\t${row.handler}\troles=${row.roles}\tplatform=${row.platform}`)
  }
}
if (process.argv.includes('--fail') && missing.length) process.exit(1)
