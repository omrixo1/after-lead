/**
 * Crée un super admin plateforme. Aucune route API ne peut le faire.
 * Usage : npm run admin:create-super
 * Lit SUPER_ADMIN_EMAIL et SUPER_ADMIN_PASSWORD une fois s’ils sont définis, sinon demande les deux.
 */
import * as readline from 'readline'
import { stdin as input, stdout as output } from 'process'

import { PrismaClient } from '@prisma/client'

import { createSuperAdminAccount } from '../src/platform-admin/create-super-admin'

const prisma = new PrismaClient()

function ask(question: string): Promise<string> {
  const rl = readline.createInterface({ input, output })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      resolve(answer)
    })
  })
}

function askHidden(question: string): Promise<string> {
  if (!input.isTTY) {
    return Promise.reject(
      new Error('Terminal interactif requis, ou définissez SUPER_ADMIN_EMAIL et SUPER_ADMIN_PASSWORD.'),
    )
  }
  output.write(question)
  input.setRawMode(true)
  return new Promise((resolve, reject) => {
    let value = ''
    const onData = (buf: Buffer) => {
      const char = buf.toString('utf8')
      if (char === '\n' || char === '\r' || char === '\u0004') {
        input.setRawMode(false)
        input.off('data', onData)
        output.write('\n')
        resolve(value)
        return
      }
      if (char === '\u0003') {
        input.setRawMode(false)
        reject(new Error('Annulé.'))
        return
      }
      if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1)
        return
      }
      value += char
    }
    input.on('data', onData)
  })
}

async function resolveCredentials(): Promise<{ email: string; password: string }> {
  const envEmail = process.env.SUPER_ADMIN_EMAIL?.trim()
  const envPassword = process.env.SUPER_ADMIN_PASSWORD
  if (envEmail && envPassword) {
    return { email: envEmail, password: envPassword }
  }
  const email = envEmail || (await ask('Email du super admin : '))
  const password = envPassword || (await askHidden('Mot de passe : '))
  return { email, password }
}

async function main() {
  const { email, password } = await resolveCredentials()
  const result = await createSuperAdminAccount(prisma, {
    email,
    password,
    userAgent: 'cli',
  })
  if (result.created) {
    // eslint-disable-next-line no-console
    console.log(`Super admin créé : ${result.email}`)
  } else {
    // eslint-disable-next-line no-console
    console.log(`Super admin déjà en place : ${result.email}`)
  }
}

main()
  .then(async () => prisma.$disconnect())
  .catch(async (error: unknown) => {
    // eslint-disable-next-line no-console
    console.error(error instanceof Error ? error.message : error)
    await prisma.$disconnect()
    process.exit(1)
  })
