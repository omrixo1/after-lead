#!/usr/bin/env node
// Local TCP proxy that adds a fixed one-way delay in front of the LOCAL Postgres,
// to reproduce remote-database round trips (e.g. Supabase pooler) with the test API.
// Usage: node scripts/perf/latency-proxy.mjs --listen 55432 --target 127.0.0.1:5432 --delay 35
import http from 'node:http'
import net from 'node:net'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const listen = Number(args.listen ?? 55432)
const [targetHost, targetPort] = String(args.target ?? '127.0.0.1:5432').split(':')
let delay = Number(args.delay ?? 35)
/** SQL statements sent by clients (Postgres protocol Execute 'E' + simple Query 'Q'). */
let statements = 0
// Control: GET http://127.0.0.1:<listen+1>/delay/<ms> (0 for fast fixture setup), /stats.
http
  .createServer((req, res) => {
    const m = req.url?.match(/^\/delay\/(\d+)$/)
    if (m) {
      delay = Number(m[1])
      console.log(`[latency-proxy] delay ${delay}ms`)
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ delay, statements }))
  })
  .listen(listen + 1, '127.0.0.1')

/** Counts frontend messages; the startup / SSL-request messages carry no type byte. */
function statementCounter() {
  let buf = Buffer.alloc(0)
  let startup = true
  return (chunk) => {
    buf = Buffer.concat([buf, chunk])
    for (;;) {
      if (startup) {
        if (buf.length < 8) return
        const len = buf.readInt32BE(0)
        if (buf.length < len) return
        const code = buf.readInt32BE(4)
        if (code !== 80877103 && code !== 80877104) startup = false
        buf = buf.subarray(len)
      } else {
        if (buf.length < 5) return
        const len = buf.readInt32BE(1)
        if (buf.length < 1 + len) return
        const type = String.fromCharCode(buf[0])
        if (type === 'E' || type === 'Q') statements += 1
        buf = buf.subarray(1 + len)
      }
    }
  }
}

if (targetHost !== '127.0.0.1' && targetHost !== 'localhost') {
  console.error('[latency-proxy] target must be the local Postgres (127.0.0.1)')
  process.exit(1)
}

/** Forwards chunks after `delay` ms, preserving order. */
function pipeDelayed(from, to) {
  const queue = []
  let timer = null
  let ended = false
  const drain = () => {
    timer = null
    const now = Date.now()
    while (queue.length && queue[0].at <= now) {
      const { chunk } = queue.shift()
      if (!to.destroyed) to.write(chunk)
    }
    if (queue.length) timer = setTimeout(drain, queue[0].at - now)
    else if (ended) to.end()
  }
  from.on('data', (chunk) => {
    const prev = queue.length ? queue[queue.length - 1].at : 0
    queue.push({ chunk, at: Math.max(Date.now() + delay, prev) })
    if (!timer) timer = setTimeout(drain, Math.max(0, queue[0].at - Date.now()))
  })
  from.on('end', () => {
    ended = true
    if (!timer) drain()
  })
  from.on('error', () => to.destroy())
}

net
  .createServer((client) => {
    const server = net.connect(Number(targetPort), targetHost)
    client.on('data', statementCounter())
    pipeDelayed(client, server)
    pipeDelayed(server, client)
    server.on('close', () => client.destroy())
    client.on('close', () => server.destroy())
  })
  .listen(listen, '127.0.0.1', () => {
    console.log(`[latency-proxy] 127.0.0.1:${listen} → ${targetHost}:${targetPort} (+${delay}ms each way)`)
  })
