import { RATE_LIMITS, SHIPPER_BASE, rateClassFor, type RateClass } from './shipper-payload'

export type ShipperResponse = {
  status: number
  body: unknown
  headers: Record<string, string>
}

export type ShipperFetch = (input: {
  method: string
  url: string
  headers: Record<string, string>
  body?: string
}) => Promise<ShipperResponse>

export class ShipperClient {
  private readonly buckets = new Map<string, { remaining: number; resetAt: number }>()

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: ShipperFetch,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly now: () => number = () => Date.now(),
  ) {}

  async request(method: string, path: string, body?: unknown, attempt = 0): Promise<ShipperResponse> {
    const klass = rateClassFor(method, path)
    await this.take(klass)
    const response = await this.fetchImpl({
      method,
      url: `${SHIPPER_BASE}${path}`,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    if ((response.status === 429 || response.status >= 500) && attempt < 3) {
      const retryAfter = Number(response.headers['retry-after'] ?? '')
      const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 200 * 2 ** attempt
      await this.sleep(wait)
      return this.request(method, path, body, attempt + 1)
    }
    return response
  }

  private async take(klass: RateClass) {
    const limit = RATE_LIMITS[klass]
    const key = klass
    const now = this.now()
    let bucket = this.buckets.get(key)
    if (!bucket || now >= bucket.resetAt) {
      bucket = { remaining: limit, resetAt: now + 60_000 }
      this.buckets.set(key, bucket)
    }
    if (bucket.remaining <= 0) {
      await this.sleep(Math.max(0, bucket.resetAt - now))
      bucket.remaining = limit
      bucket.resetAt = this.now() + 60_000
    }
    bucket.remaining -= 1
  }
}
