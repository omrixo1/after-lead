/**
 * Per-worker Postgres schema names for Jest (`jest_1` …).
 * Database stays `afterlead_test`; isolation is the schema, not a second DB.
 */
'use strict'

const SCHEMA_RE = /^jest_[1-9][0-9]*$/

function workerSchemaName(workerId) {
  const n = String(workerId || '1').replace(/[^0-9]/g, '') || '1'
  return `jest_${n}`
}

function assertSchemaName(schema) {
  if (!SCHEMA_RE.test(schema)) {
    throw new Error(`Invalid Jest worker schema: ${schema}`)
  }
  return schema
}

function withWorkerSchema(url, schema) {
  assertSchemaName(schema)
  const u = new URL(url)
  u.searchParams.set('schema', schema)
  u.searchParams.set('connection_limit', u.searchParams.get('connection_limit') || '10')
  return u.toString()
}

function schemaFromUrl(url) {
  try {
    return new URL(url).searchParams.get('schema') || 'public'
  } catch {
    return 'public'
  }
}

module.exports = {
  SCHEMA_RE,
  workerSchemaName,
  assertSchemaName,
  withWorkerSchema,
  schemaFromUrl,
}
