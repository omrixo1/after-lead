import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { PrismaService } from '../prisma/prisma.service'

function utcTodayYmd(): string {
  return new Date().toISOString().slice(0, 10)
}

function roundRate(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000
}

@Injectable()
export class FxService implements OnModuleInit {
  private readonly logger = new Logger(FxService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureTodayRate('USD', 'TND')
    } catch (err) {
      this.logger.warn(`FX init fetch skipped: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  async getRate(from: string, to: string): Promise<number> {
    const f = from.trim().toUpperCase()
    const t = to.trim().toUpperCase()
    if (f === t) return 1

    const today = utcTodayYmd()
    const row = await this.prisma.fxRateDaily.findUnique({
      where: {
        fromCurrency_toCurrency_rateDate: {
          fromCurrency: f,
          toCurrency: t,
          rateDate: new Date(`${today}T00:00:00.000Z`),
        },
      },
    })
    if (row?.rate && row.rate > 0) return row.rate

    const latest = await this.prisma.fxRateDaily.findFirst({
      where: { fromCurrency: f, toCurrency: t },
      orderBy: { rateDate: 'desc' },
    })
    if (latest?.rate && latest.rate > 0) return latest.rate

    if (f === 'TND' && t === 'USD') {
      const inv = await this.getRate('USD', 'TND')
      return inv > 0 ? roundRate(1 / inv) : 0
    }

    throw new Error(`Aucun taux FX disponible pour ${f}→${t}`)
  }

  async convertAmount(amount: number, from: string, to: string): Promise<number> {
    const rate = await this.getRate(from, to)
    return roundRate(amount * rate)
  }

  async getLatestRateMeta(from: string, to: string): Promise<{ rate: number; rateDate: string }> {
    const rate = await this.getRate(from, to)
    const today = utcTodayYmd()
    const row =
      (await this.prisma.fxRateDaily.findUnique({
        where: {
          fromCurrency_toCurrency_rateDate: {
            fromCurrency: from.toUpperCase(),
            toCurrency: to.toUpperCase(),
            rateDate: new Date(`${today}T00:00:00.000Z`),
          },
        },
      })) ??
      (await this.prisma.fxRateDaily.findFirst({
        where: { fromCurrency: from.toUpperCase(), toCurrency: to.toUpperCase() },
        orderBy: { rateDate: 'desc' },
      }))

    const rateDate = row?.rateDate ? row.rateDate.toISOString().slice(0, 10) : today
    return { rate, rateDate }
  }

  async ensureTodayRate(from: string, to: string): Promise<number> {
    const f = from.trim().toUpperCase()
    const t = to.trim().toUpperCase()
    const today = utcTodayYmd()
    const existing = await this.prisma.fxRateDaily.findUnique({
      where: {
        fromCurrency_toCurrency_rateDate: {
          fromCurrency: f,
          toCurrency: t,
          rateDate: new Date(`${today}T00:00:00.000Z`),
        },
      },
    })
    if (existing?.rate && existing.rate > 0) return existing.rate

    try {
      const fetched = await this.fetchLiveRate(f, t)
      await this.prisma.fxRateDaily.upsert({
        where: {
          fromCurrency_toCurrency_rateDate: {
            fromCurrency: f,
            toCurrency: t,
            rateDate: new Date(`${today}T00:00:00.000Z`),
          },
        },
        create: {
          fromCurrency: f,
          toCurrency: t,
          rate: fetched.rate,
          rateDate: new Date(`${today}T00:00:00.000Z`),
          source: fetched.source,
        },
        update: {
          rate: fetched.rate,
          source: fetched.source,
          fetchedAt: new Date(),
        },
      })
      this.logger.log(`FX ${f}→${t} = ${fetched.rate} (${fetched.source})`)
      return fetched.rate
    } catch (err) {
      const fallback = await this.prisma.fxRateDaily.findFirst({
        where: { fromCurrency: f, toCurrency: t },
        orderBy: { rateDate: 'desc' },
      })
      if (fallback?.rate && fallback.rate > 0) {
        this.logger.warn(
          `FX fetch failed (${err instanceof Error ? err.message : err}), using last known ${fallback.rate}`,
        )
        return fallback.rate
      }
      throw err
    }
  }

  private async fetchLiveRate(
    from: string,
    to: string,
  ): Promise<{ rate: number; source: string }> {
    const apiKey = this.config.get<string>('EXCHANGE_RATE_API_KEY')?.trim()

    if (apiKey) {
      const url = `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/pair/${from}/${to}`
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) throw new Error(`exchangerate-api HTTP ${res.status}`)
      const body = (await res.json()) as { result?: string; conversion_rate?: number }
      if (body.result !== 'success' || !body.conversion_rate || body.conversion_rate <= 0) {
        throw new Error('exchangerate-api invalid response')
      }
      return { rate: roundRate(body.conversion_rate), source: 'exchangerate-api.com' }
    }

    if (from === 'USD') {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) throw new Error(`open.er-api HTTP ${res.status}`)
      const body = (await res.json()) as { rates?: Record<string, number> }
      const rate = body.rates?.[to]
      if (!rate || rate <= 0) throw new Error(`open.er-api missing rate for ${to}`)
      return { rate: roundRate(rate), source: 'open.er-api.com' }
    }

    if (to === 'USD') {
      const res = await fetch(`https://open.er-api.com/v6/latest/${from}`, {
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) throw new Error(`open.er-api HTTP ${res.status}`)
      const body = (await res.json()) as { rates?: Record<string, number> }
      const rate = body.rates?.USD
      if (!rate || rate <= 0) throw new Error(`open.er-api missing USD rate for ${from}`)
      return { rate: roundRate(rate), source: 'open.er-api.com' }
    }

    const viaUsd = await this.fetchLiveRate('USD', to)
    const usdFrom = await this.fetchLiveRate('USD', from)
    return {
      rate: roundRate(viaUsd.rate / usdFrom.rate),
      source: 'open.er-api.com (cross)',
    }
  }
}
