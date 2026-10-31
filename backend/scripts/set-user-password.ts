/**
 * Remplace le mot de passe d’un utilisateur (bcrypt 12, +tokenVersion, audit).
 *
 *   npm run user:set-password -- --email omrixo@erp.com
 *
 * Affiche le host DB et demande confirmation. Mot de passe saisi en hidden.
 */
import * as bcrypt from 'bcrypt'
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'
import * as readline from 'readline'

loadDotenv({ path: resolve(__dirname, '../.env') })

import { PrismaClient } from '@prisma/client'

import { assertStrongPassword } from '../src/platform-admin/password-policy'
import { describeDatabaseMode, parseDatabaseUrl } from '../src/prisma/db-url'

function getArg(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('-')) {
    return process.argv[i + 1]
  }
  const pref = `${name}=`
  const hit = process.argv.find((a) => a.startsWith(pref))
  return hit ? hit.slice(pref.length) : undefined
}

function hiddenPrompt(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
    const stdin = process.stdin
    const wasRaw = stdin.isRaw
    if (stdin.isTTY) stdin.setRawMode(true)

    process.stderr.write(question)
    let buf = ''
    const onData = (char: Buffer) => {
      const c = char.toString('utf8')
      if (c === '\n' || c === '\r' || c === '\u0004') {
        if (stdin.isTTY) stdin.setRawMode(wasRaw ?? false)
        stdin.removeListener('data', onData)
        rl.close()
        process.stderr.write('\n')
        resolve(buf)
        return
      }
      if (c === '\u0003') {
        if (stdin.isTTY) stdin.setRawMode(wasRaw ?? false)
        stdin.removeListener('data', onData)
        rl.close()
        reject(new Error('Interrupted'))
        return
      }
      if (c === '\u007f' || c === '\b') {
        buf = buf.slice(0, -1)
        return
      }
      buf += c
    }
    stdin.on('data', onData)
  })
}

async function confirm(question: string): Promise<boolean> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr })
  const answer = await new Promise<string>((resolve) => {
    rl.question(question, (a) => {
      rl.close()
      resolve(a)
    })
  })
  return /^y(es)?$/i.test(answer.trim())
}

async function main() {
  const emailRaw = getArg('--email')
  if (!emailRaw) {
    console.error('Usage: npm run user:set-password -- --email <email>')
    process.exit(1)
  }
  const email = emailRaw.toLowerCase().trim()

  const url = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL / DIRECT_URL requis')
  if (process.env.DIRECT_URL) process.env.DATABASE_URL = process.env.DIRECT_URL

  const parsed = parseDatabaseUrl(url)
  const mode = describeDatabaseMode(url)
  console.error(`DB host=${parsed.host} database=${parsed.database} mode=${mode.mode}`)

  const okHost = await confirm(
    `Confirmer le changement de mot de passe pour ${email} sur ${parsed.host} ? (yes/no) `,
  )
  if (!okHost) {
    console.error('Annulé.')
    process.exit(0)
  }

  const password = await hiddenPrompt('Nouveau mot de passe (hidden) : ')
  const again = await hiddenPrompt('Confirmer le mot de passe : ')
  if (password !== again) {
    console.error('Les mots de passe ne correspondent pas.')
    process.exit(1)
  }
  assertStrongPassword(password, email)

  const prisma = new PrismaClient()
  try {
    const user = await prisma.user.findUnique({ where: { email } })
    if (!user) {
      console.error(`Utilisateur introuvable : ${email}`)
      process.exit(1)
    }

    const passwordHash = await bcrypt.hash(password, 12)
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
      },
      select: { id: true, email: true, tokenVersion: true },
    })

    await prisma.auditLog.create({
      data: {
        actorUserId: updated.id,
        userId: updated.id,
        userEmail: updated.email,
        action: 'user.password.set_cli',
        description: `Mot de passe mis à jour via CLI · ${email}`,
        targetType: 'User',
        targetId: updated.id,
        entityType: 'User',
        entityId: updated.id,
        metadata: { email, host: parsed.host, database: parsed.database },
        userAgent: 'cli:user:set-password',
        category: 'users',
      },
    })

    console.error(
      `OK : ${updated.email} · tokenVersion=${updated.tokenVersion} · host=${parsed.host}`,
    )
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
