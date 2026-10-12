import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import * as handoff from './src/dashboard/mock-api/builder-handoff-store'
import * as store from './src/dashboard/mock-api/server-store'

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.end(JSON.stringify(data))
}

export function mockDashboardApiPlugin(): Plugin {
  return {
    name: 'mock-dashboard-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? ''
        if (!url.startsWith('/mock-api/')) return next()

        if (req.method === 'OPTIONS') {
          sendJson(res, 204, null)
          return
        }

        try {
          const path = url.split('?')[0]

          if (path === '/mock-api/builder-handoff' && req.method === 'POST') {
            const body = JSON.parse(await readBody(req)) as {
              id?: string
              websiteId: string
              pageId: string
              content: unknown
              theme?: Record<string, unknown>
              pageName?: string
              accessToken?: string | null
              catalog: unknown
            }
            const id = handoff.createBuilderHandoff(
              {
                websiteId: body.websiteId,
                pageId: body.pageId,
                content: body.content as handoff.BuilderHandoffPayload['content'],
                theme: body.theme ?? {},
                pageName: body.pageName,
                accessToken: body.accessToken ?? null,
                catalog: body.catalog as handoff.BuilderHandoffPayload['catalog'],
              },
              body.id,
            )
            sendJson(res, 201, { id })
            return
          }

          const handoffGet = path.match(/^\/mock-api\/builder-handoff\/([^/]+)$/)
          if (handoffGet && req.method === 'GET') {
            const payload = handoff.consumeBuilderHandoff(handoffGet[1])
            if (!payload) {
              sendJson(res, 404, { error: 'Handoff expired or not found' })
              return
            }
            sendJson(res, 200, payload)
            return
          }

          if (path === '/mock-api/store') {
            if (req.method === 'GET') {
              sendJson(res, 200, store.getStoreSnapshot())
              return
            }
            if (req.method === 'PUT') {
              const body = JSON.parse(await readBody(req))
              store.replaceStore(body)
              sendJson(res, 200, { ok: true })
              return
            }
          }

          if (path === '/mock-api/catalog/products' && req.method === 'GET') {
            sendJson(res, 200, store.listProducts())
            return
          }

          if (path === '/mock-api/catalog/products' && req.method === 'POST') {
            const body = JSON.parse(await readBody(req))
            sendJson(res, 201, store.createProduct(body))
            return
          }

          const productDup = path.match(/^\/mock-api\/catalog\/products\/([^/]+)\/duplicate$/)
          if (productDup && req.method === 'POST') {
            const dup = store.duplicateProduct(productDup[1])
            sendJson(res, dup ? 201 : 404, dup ?? { error: 'Not found' })
            return
          }

          const productId = path.match(/^\/mock-api\/catalog\/products\/([^/]+)$/)
          if (productId) {
            if (req.method === 'GET') {
              const p = store.getProduct(productId[1])
              sendJson(res, p ? 200 : 404, p ?? { error: 'Not found' })
              return
            }
            if (req.method === 'PATCH') {
              const body = JSON.parse(await readBody(req))
              const p = store.updateProduct(productId[1], body)
              sendJson(res, p ? 200 : 404, p ?? { error: 'Not found' })
              return
            }
            if (req.method === 'DELETE') {
              sendJson(res, 200, { ok: store.deleteProduct(productId[1]) })
              return
            }
          }

          if (path === '/mock-api/catalog/collections' && req.method === 'GET') {
            sendJson(res, 200, store.listCollections())
            return
          }
          if (path === '/mock-api/catalog/collections' && req.method === 'POST') {
            const body = JSON.parse(await readBody(req))
            sendJson(res, 201, store.createCollection(body))
            return
          }

          const colId = path.match(/^\/mock-api\/catalog\/collections\/([^/]+)$/)
          if (colId) {
            if (req.method === 'PATCH') {
              const body = JSON.parse(await readBody(req))
              const c = store.updateCollection(colId[1], body)
              sendJson(res, c ? 200 : 404, c ?? { error: 'Not found' })
              return
            }
            if (req.method === 'DELETE') {
              sendJson(res, 200, { ok: store.deleteCollection(colId[1]) })
              return
            }
          }

          if (path === '/mock-api/websites' && req.method === 'GET') {
            sendJson(res, 200, store.listWebsites())
            return
          }
          if (path === '/mock-api/websites' && req.method === 'POST') {
            const body = JSON.parse(await readBody(req))
            if (store.subdomainTaken(body.subdomain)) {
              sendJson(res, 409, { error: 'Subdomain taken' })
              return
            }
            sendJson(res, 201, store.createWebsite(body))
            return
          }

          const webDup = path.match(/^\/mock-api\/websites\/([^/]+)\/duplicate$/)
          if (webDup && req.method === 'POST') {
            const dup = store.duplicateWebsite(webDup[1])
            sendJson(res, dup ? 201 : 404, dup ?? { error: 'Not found' })
            return
          }

          const webPages = path.match(/^\/mock-api\/websites\/([^/]+)\/pages$/)
          if (webPages && req.method === 'GET') {
            sendJson(res, 200, store.listPages(webPages[1]))
            return
          }
          if (webPages && req.method === 'POST') {
            const body = JSON.parse(await readBody(req))
            sendJson(res, 201, store.createLandingPage(webPages[1], body))
            return
          }

          const webId = path.match(/^\/mock-api\/websites\/([^/]+)$/)
          if (webId) {
            if (req.method === 'GET') {
              const w = store.getWebsite(webId[1])
              sendJson(res, w ? 200 : 404, w ?? { error: 'Not found' })
              return
            }
            if (req.method === 'PATCH') {
              const body = JSON.parse(await readBody(req))
              if (body.subdomain && store.subdomainTaken(body.subdomain, webId[1])) {
                sendJson(res, 409, { error: 'Subdomain taken' })
                return
              }
              const w = store.updateWebsite(webId[1], body)
              sendJson(res, w ? 200 : 404, w ?? { error: 'Not found' })
              return
            }
            if (req.method === 'DELETE') {
              sendJson(res, 200, { ok: store.deleteWebsite(webId[1]) })
              return
            }
          }

          const pageDup = path.match(/^\/mock-api\/pages\/([^/]+)\/duplicate$/)
          if (pageDup && req.method === 'POST') {
            const dup = store.duplicatePage(pageDup[1])
            sendJson(res, dup ? 201 : 404, dup ?? { error: 'Not found' })
            return
          }

          const pageContent = path.match(/^\/mock-api\/pages\/([^/]+)\/content$/)
          if (pageContent) {
            if (req.method === 'GET') {
              const c = store.getPageContent(pageContent[1])
              sendJson(res, c ? 200 : 404, c ?? { error: 'Not found' })
              return
            }
            if (req.method === 'PUT') {
              const body = JSON.parse(await readBody(req))
              const ok = store.savePageContent(pageContent[1], body)
              sendJson(res, ok ? 200 : 404, { ok })
              return
            }
          }

          const pageId = path.match(/^\/mock-api\/pages\/([^/]+)$/)
          if (pageId) {
            if (req.method === 'GET') {
              const p = store.getPage(pageId[1])
              sendJson(res, p ? 200 : 404, p ?? { error: 'Not found' })
              return
            }
            if (req.method === 'PATCH') {
              const body = JSON.parse(await readBody(req))
              const p = store.updatePage(pageId[1], body)
              sendJson(res, p ? 200 : 404, p ?? { error: 'Not found' })
              return
            }
            if (req.method === 'DELETE') {
              sendJson(res, 200, { ok: store.deletePage(pageId[1]) })
              return
            }
          }

          sendJson(res, 404, { error: 'Not found' })
        } catch (err) {
          sendJson(res, 500, { error: String(err) })
        }
      })
    },
  }
}
