#!/usr/bin/env node
/**
 * Échoue si une migration sous backend/prisma/migrations/ contient une
 * opération destructive (DROP TABLE / DROP COLUMN / ALTER … TYPE / RENAME)
 * sans fichier DESTRUCTIVE_APPROVED dans le dossier de la migration.
 *
 * Ignore migrations_pending/ (jamais appliqué par migrate deploy).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const migrationsDir = path.join(root, 'backend/prisma/migrations')

const DESTRUCTIVE_RE =
  /\bDROP\s+TABLE\b|\bDROP\s+COLUMN\b|\bALTER\s+COLUMN\b[\s\S]{0,120}?\bTYPE\b|\bRENAME\s+(TO|COLUMN|TABLE)\b/i

if (!fs.existsSync(migrationsDir)) {
  console.error('ERREUR : dossier migrations introuvable:', migrationsDir)
  process.exit(1)
}

const offenders = []
for (const name of fs.readdirSync(migrationsDir)) {
  const dir = path.join(migrationsDir, name)
  if (!fs.statSync(dir).isDirectory()) continue
  const sqlPath = path.join(dir, 'migration.sql')
  if (!fs.existsSync(sqlPath)) continue
  const sql = fs.readFileSync(sqlPath, 'utf8')
  if (!DESTRUCTIVE_RE.test(sql)) continue
  const approved = path.join(dir, 'DESTRUCTIVE_APPROVED')
  if (fs.existsSync(approved)) continue
  offenders.push(name)
}

if (offenders.length) {
  console.error(
    'ERREUR : migration(s) destructive(s) sans DESTRUCTIVE_APPROVED :',
  )
  for (const o of offenders) console.error(`  - ${o}`)
  console.error(
    'Ajoutez un fichier DESTRUCTIVE_APPROVED dans le dossier de la migration après revue.',
  )
  process.exit(1)
}

console.log('OK : aucune migration destructive non approuvée')
