import { Logger } from '@nestjs/common'

import { ProviderAuthError } from '../../core/provider-auth-error'
import { readShopifyErrorResponse } from './shopify-http-error'
import type { ShopifyThrottleStatus } from './shopify-orders-fetch'

export class ShopifyGraphqlError extends Error {
  readonly operation: string
  readonly messages: string[]
  readonly kind: 'http' | 'graphql' | 'userErrors'

  constructor(operation: string, messages: string[], kind: 'http' | 'graphql' | 'userErrors') {
    const unique = [...new Set(messages.map((m) => m.trim()).filter(Boolean))]
    super(`[Shopify GraphQL:${operation}] ${unique.join('; ') || 'erreur'}`)
    this.name = 'ShopifyGraphqlError'
    this.operation = operation
    this.messages = unique
    this.kind = kind
  }
}

export type ShopifyGraphqlRequestArgs = {
  shop: string
  accessToken: string
  apiVersion: string
  /** Nom court pour les logs (ex. ProductsPage, webhookSubscriptionCreate). */
  operation: string
  query: string
  variables?: Record<string, unknown>
  maxRetries?: number
  fetchImpl?: typeof fetch
  logger?: Logger
  sleep?: (ms: number) => Promise<void>
}

export type ShopifyGraphqlResponse<T> = {
  data: T
  extensions?: {
    cost?: {
      throttleStatus?: ShopifyThrottleStatus
    }
  }
  headers: Headers
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Parcourt `data` et collecte tous les `userErrors[].message`. */
export function collectGraphqlUserErrors(data: unknown): string[] {
  const out: string[] = []
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    const obj = node as Record<string, unknown>
    if (Array.isArray(obj.userErrors)) {
      for (const err of obj.userErrors) {
        if (err && typeof err === 'object') {
          const msg = (err as { message?: unknown }).message
          if (msg != null && String(msg).trim()) out.push(String(msg).trim())
        }
      }
    }
    for (const value of Object.values(obj)) walk(value)
  }
  walk(data)
  return out
}

/**
 * Client GraphQL Admin Shopify unique.
 * Échoue sur HTTP non-OK, `errors[]`, et tout `userErrors` dans la réponse.
 */
export async function shopifyGraphqlRequest<T = Record<string, unknown>>(
  args: ShopifyGraphqlRequestArgs,
): Promise<ShopifyGraphqlResponse<T>> {
  const fetchImpl = args.fetchImpl ?? globalThis.fetch
  const logger = args.logger
  const sleep = args.sleep ?? defaultSleep
  const maxRetries = Math.max(1, args.maxRetries ?? 6)
  const url = `https://${args.shop.replace(/\/$/, '')}/admin/api/${args.apiVersion}/graphql.json`

  let attempt = 0
  while (attempt < maxRetries) {
    attempt += 1
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': args.accessToken,
      },
      body: JSON.stringify({
        query: args.query,
        variables: args.variables ?? {},
      }),
    })

    if (res.status === 401 || res.status === 403) {
      const detail = await readShopifyErrorResponse(res, args.operation)
      const err = new ProviderAuthError(detail.message, res.status)
      logger?.error(`Shopify GraphQL ${detail.message}`)
      throw err
    }

    if (res.status === 429) {
      const retryAfter = Number(res.headers.get('retry-after') || '2')
      const waitMs = (Number.isFinite(retryAfter) ? retryAfter : 2) * 1000
      logger?.warn(`Shopify GraphQL ${args.operation}: 429 — retry in ${waitMs}ms`)
      await sleep(waitMs)
      continue
    }

    let json: {
      data?: T | null
      errors?: Array<{ message?: string }>
      extensions?: ShopifyGraphqlResponse<T>['extensions']
    }
    try {
      json = (await res.json()) as typeof json
    } catch {
      const err = new ShopifyGraphqlError(
        args.operation,
        [`HTTP ${res.status} — corps JSON invalide`],
        'http',
      )
      logger?.error(err.message)
      throw err
    }

    const gqlMessages = (json.errors ?? [])
      .map((e) => e.message?.trim())
      .filter((m): m is string => Boolean(m))

    if (gqlMessages.some((m) => /throttl/i.test(m))) {
      logger?.warn(`Shopify GraphQL ${args.operation}: throttle — retry`)
      await sleep(2000 * attempt)
      continue
    }

    if (!res.ok) {
      const requestId = res.headers.get('x-request-id') || res.headers.get('x-requestid')
      const messages = gqlMessages.length ? gqlMessages : [`HTTP ${res.status}`]
      if (requestId) messages.push(`x-request-id=${requestId}`)
      const err = new ShopifyGraphqlError(
        args.operation,
        messages,
        gqlMessages.length ? 'graphql' : 'http',
      )
      logger?.error(
        `Shopify GraphQL ${args.operation}: HTTP ${res.status}` +
          (requestId ? ` x-request-id=${requestId}` : '') +
          (gqlMessages.length ? ` ${gqlMessages.join('; ')}` : ''),
      )
      throw err
    }

    if (gqlMessages.length) {
      const err = new ShopifyGraphqlError(args.operation, gqlMessages, 'graphql')
      logger?.error(err.message)
      throw err
    }

    const userErrors = collectGraphqlUserErrors(json.data)
    if (userErrors.length) {
      const err = new ShopifyGraphqlError(args.operation, userErrors, 'userErrors')
      logger?.error(err.message)
      throw err
    }

    if (json.data == null) {
      const err = new ShopifyGraphqlError(args.operation, ['data manquante'], 'graphql')
      logger?.error(err.message)
      throw err
    }

    return {
      data: json.data,
      extensions: json.extensions,
      headers: res.headers ?? new Headers(),
    }
  }

  const err = new ShopifyGraphqlError(
    args.operation,
    ['trop de retries (429 / throttle)'],
    'http',
  )
  logger?.error(err.message)
  throw err
}

export function isShopifyGraphqlError(err: unknown): err is ShopifyGraphqlError {
  return err instanceof ShopifyGraphqlError
}
