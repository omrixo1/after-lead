import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { MembershipRole } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'
import type { AiDataScopes } from '../ai-access.types'
import {
  AiToolsService,
  type AiEntityChip,
  type AiToolActor,
} from '../ai-tools.service'
import { fillTemplate, flattenToolData } from './intents.format'
import {
  followupLabels,
  getIntentById,
  listIntents,
  loadIntentLibrary,
  matchIntent,
} from './intents.matcher'
import {
  ensureIntentLibraryLoaded,
  isIntentLibraryAvailable,
  periodToPreset,
  pickAnswerLang,
  resolvePeriodToken,
} from './intents.library'
import { normalizeIntentText } from './intents.normalize'
import { renderBlock } from './intents.render'
import type {
  AnswerLang,
  IntentDef,
  IntentReply,
  IntentResolveContext,
} from './intents.types'

@Injectable()
export class AiIntentsService implements OnModuleInit {
  private readonly logger = new Logger(AiIntentsService.name)

  constructor(
    private readonly tools: AiToolsService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    const status = ensureIntentLibraryLoaded()
    if (!status.ok) {
      this.logger.warn(
        `Fast-path intents unavailable (${status.error ?? 'unknown'}) — LLM only.`,
      )
    }
  }

  list() {
    return listIntents()
  }

  library() {
    return loadIntentLibrary()
  }

  isAvailable() {
    return isIntentLibraryAvailable()
  }

  async loadOverrides(): Promise<
    Record<
      string,
      {
        enabled?: boolean
        patterns?: IntentDef['patterns']
        answer?: IntentDef['answer']
        template?: IntentDef['template']
      }
    >
  > {
    const rows = await this.prisma.aiIntentOverride.findMany()
    const out: Record<
      string,
      {
        enabled?: boolean
        patterns?: IntentDef['patterns']
        answer?: IntentDef['answer']
        template?: IntentDef['template']
      }
    > = {}
    for (const r of rows) {
      out[r.intentId] = {
        enabled: r.enabled,
        patterns: (r.patterns as IntentDef['patterns']) ?? undefined,
        answer: (r.answer as IntentDef['answer']) ?? undefined,
        template: (r.template as IntentDef['template']) ?? undefined,
      }
    }
    return out
  }

  /**
   * Resolve a user message against the fast-path library.
   * Returns null when unmatched → caller should invoke the LLM.
   */
  async resolve(
    ctx: IntentResolveContext & { actor: AiToolActor },
  ): Promise<IntentReply | null> {
    const lib = loadIntentLibrary()
    if (!lib) {
      // Soft-fail: never block chat — caller falls back to LLM.
      return null
    }
    const overrides = ctx.overrides ?? (await this.loadOverrides())
    const disabledIds = new Set(
      Object.entries(overrides)
        .filter(([, v]) => v.enabled === false)
        .map(([id]) => id),
    )
    for (const id of ctx.disabledIds ?? []) disabledIds.add(id)

    const match = matchIntent(ctx.message, {
      role: ctx.role,
      scopes: ctx.scopes,
      disabledIds,
      overrides,
    })

    const answerLang = pickAnswerLang(ctx.locale, 'fr')

    if (match.kind === 'unmatched') {
      await this.recordUnmatched(ctx.message, ctx.locale)
      return null
    }

    if (match.kind === 'denied') {
      const text =
        lib.fallback.no_permission_reply[answerLang] ||
        lib.fallback.no_permission_reply.fr
      await this.bumpStat(match.hit.intent.id, 'denied')
      return {
        intentId: match.hit.intent.id,
        score: match.hit.score,
        fastPath: true,
        text,
        links: [],
        followups: [],
        reason: 'no_permission',
      }
    }

    const { intent, score, patternLang } = match.hit
    const lang = pickAnswerLang(ctx.locale, patternLang)

    if (intent.type === 'static') {
      const text =
        intent.answer?.[lang] ||
        intent.answer?.fr ||
        intent.answer?.en ||
        ''
      await this.bumpStat(intent.id, 'hit')
      return {
        intentId: intent.id,
        score,
        fastPath: true,
        text,
        links: intent.links ?? [],
        followups: followupLabels(intent.followups, lang),
        reason: 'static',
      }
    }

    // data intent
    const missingAsk = this.checkRequires(intent, ctx)
    if (missingAsk) {
      const ask =
        intent.ask_if_missing?.[lang] ||
        intent.ask_if_missing?.fr ||
        missingAsk
      await this.bumpStat(intent.id, 'hit')
      return {
        intentId: intent.id,
        score,
        fastPath: true,
        text: ask,
        links: intent.links ?? [],
        followups: followupLabels(intent.followups, lang),
        reason: 'ask_missing',
      }
    }

    const toolName = intent.tool?.name
    if (!toolName) {
      return null
    }

    const input = this.buildToolInput(intent, ctx)
    const result = await this.tools.execute(ctx.actor, toolName, input)

    if (!result.ok) {
      if (result.missing?.includes('scope')) {
        const text =
          lib.fallback.no_permission_reply[lang] ||
          lib.fallback.no_permission_reply.fr
        await this.bumpStat(intent.id, 'denied')
        return {
          intentId: intent.id,
          score,
          fastPath: true,
          text,
          links: [],
          followups: [],
          reason: 'no_permission',
        }
      }
      // tool failure → fall back to LLM
      return null
    }

    const flat = flattenToolData(result.data)
    const template =
      intent.template?.[lang] ||
      intent.template?.fr ||
      intent.template?.en ||
      ''
    let text = template ? fillTemplate(template, flat) : ''

    let renderMarkdown = ''
    if (intent.render) {
      renderMarkdown = renderBlock(intent.render, result.data, lang)
      if (renderMarkdown) {
        text = text ? `${text}\n\n${renderMarkdown}` : renderMarkdown
      }
    }

    if (!text.trim()) {
      text =
        lang === 'en'
          ? 'Here is what I found.'
          : lang === 'ar'
            ? 'إليك ما وجدته.'
            : 'Voici ce que j’ai trouvé.'
      if (renderMarkdown) text = `${text}\n\n${renderMarkdown}`
    }

    await this.bumpStat(intent.id, 'hit')
    return {
      intentId: intent.id,
      score,
      fastPath: true,
      text,
      links: intent.links ?? [],
      followups: followupLabels(intent.followups, lang),
      renderMarkdown: renderMarkdown || undefined,
      entities: result.entities,
      reason: 'data',
    }
  }

  async recordHit(args: {
    messageId?: string | null
    intentId: string | null
    kind: 'hit' | 'denied' | 'unmatched' | 'llm_fallback'
    score: number
    query: string
  }) {
    const { normalized } = normalizeIntentText(args.query)
    await this.prisma.aiIntentHit.create({
      data: {
        messageId: args.messageId ?? null,
        intentId: args.intentId,
        kind: args.kind,
        score: args.score,
        queryNorm: normalized.slice(0, 240),
      },
    })
  }

  async applyFeedback(messageId: string, feedback: 1 | -1 | null) {
    const hit = await this.prisma.aiIntentHit.findFirst({
      where: { messageId },
    })
    if (!hit?.intentId) return
    const dayKey = this.tunisDayKey()
    const data =
      feedback === 1
        ? { thumbsUp: { increment: 1 } }
        : feedback === -1
          ? { thumbsDown: { increment: 1 } }
          : {}
    if (!Object.keys(data).length) return
    await this.prisma.aiIntentStat.upsert({
      where: {
        intentId_dayKey: { intentId: hit.intentId, dayKey },
      },
      create: {
        intentId: hit.intentId,
        dayKey,
        hits: 0,
        denied: 0,
        thumbsUp: feedback === 1 ? 1 : 0,
        thumbsDown: feedback === -1 ? 1 : 0,
      },
      update: data,
    })
  }

  async adminList() {
    const intents = listIntents()
    const overrides = await this.loadOverrides()
    const stats = await this.prisma.aiIntentStat.groupBy({
      by: ['intentId'],
      _sum: {
        hits: true,
        denied: true,
        thumbsUp: true,
        thumbsDown: true,
      },
    })
    const unmatchedTotal = await this.prisma.aiIntentHit.count({
      where: { kind: { in: ['unmatched', 'llm_fallback'] } },
    })
    const hitTotal = await this.prisma.aiIntentHit.count({
      where: { kind: 'hit' },
    })
    const byId = new Map(
      stats.map((s) => [
        s.intentId,
        {
          hits: s._sum.hits ?? 0,
          denied: s._sum.denied ?? 0,
          thumbsUp: s._sum.thumbsUp ?? 0,
          thumbsDown: s._sum.thumbsDown ?? 0,
        },
      ]),
    )
    const lib = loadIntentLibrary()
    return {
      version: lib?.version ?? '0',
      matchThreshold: lib?.conventions.match_threshold ?? 0.82,
      fallbackRate:
        hitTotal + unmatchedTotal === 0
          ? 0
          : unmatchedTotal / (hitTotal + unmatchedTotal),
      intents: intents.map((i) => {
        const o = overrides[i.id]
        const st = byId.get(i.id) ?? {
          hits: 0,
          denied: 0,
          thumbsUp: 0,
          thumbsDown: 0,
        }
        return {
          ...i,
          enabled: o?.enabled !== false,
          override: o ?? null,
          stats: st,
        }
      }),
    }
  }

  async adminPatch(
    intentId: string,
    patch: {
      enabled?: boolean
      patterns?: IntentDef['patterns']
      answer?: IntentDef['answer']
      template?: IntentDef['template']
    },
  ) {
    if (!getIntentById(intentId)) {
      throw new Error(`Unknown intent: ${intentId}`)
    }
    return this.prisma.aiIntentOverride.upsert({
      where: { intentId },
      create: {
        intentId,
        enabled: patch.enabled ?? true,
        patterns: patch.patterns ?? undefined,
        answer: patch.answer ?? undefined,
        template: patch.template ?? undefined,
      },
      update: {
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.patterns !== undefined ? { patterns: patch.patterns } : {}),
        ...(patch.answer !== undefined ? { answer: patch.answer } : {}),
        ...(patch.template !== undefined ? { template: patch.template } : {}),
      },
    })
  }

  async topUnmatched(limit = 40) {
    return this.prisma.aiUnmatchedQuery.findMany({
      orderBy: [{ hitCount: 'desc' }, { lastSeenAt: 'desc' }],
      take: Math.min(Math.max(limit, 1), 100),
    })
  }

  private checkRequires(
    intent: IntentDef,
    ctx: IntentResolveContext,
  ): string | null {
    const reqs = intent.requires ?? []
    if (!reqs.length) return null
    const mentions = ctx.mentions ?? []
    for (const r of reqs) {
      if (r === 'order_ref_or_mention') {
        if (!mentions.some((m) => m.type === 'order')) {
          return (
            intent.ask_if_missing?.fr ||
            'Quelle commande ? Tapez @ suivi du numéro.'
          )
        }
      }
      if (r === 'phone_or_mention') {
        if (
          !mentions.some((m) => m.type === 'customer' || m.type === 'order')
        ) {
          return 'Indiquez un client (@) ou un numéro de téléphone.'
        }
      }
      if (r === 'product_mention') {
        if (!mentions.some((m) => m.type === 'product')) {
          return 'Quel produit ? Tapez @ pour le citer.'
        }
      }
    }
    return null
  }

  private buildToolInput(
    intent: IntentDef,
    ctx: IntentResolveContext,
  ): Record<string, unknown> {
    const params = { ...(intent.tool?.params ?? {}) }
    const name = intent.tool?.name ?? ''
    const mentions = ctx.mentions ?? []
    const periodRaw = params.period
    const period = resolvePeriodToken(
      periodRaw,
      ctx.message,
      loadIntentLibrary()?.conventions.period_default ?? 'today',
    )
    const preset = periodToPreset(period)

    switch (name) {
      case 'getMetrics':
        return { preset }
      case 'getOrder': {
        const m = mentions.find((x) => x.type === 'order')
        return { orderId: m?.id ?? '' }
      }
      case 'searchOrders': {
        const m =
          mentions.find((x) => x.type === 'order') ||
          mentions.find((x) => x.type === 'customer')
        const q =
          m?.label ||
          (typeof params.q === 'string' ? params.q : '') ||
          ctx.message.slice(0, 80)
        return {
          q,
          limit: Number(params.limit ?? 10),
        }
      }
      case 'getStock': {
        const m = mentions.find((x) => x.type === 'product')
        const filter = params.filter
        const q =
          m?.label ||
          (filter === 'low_or_out' ? 'a' : '') ||
          String(params.product ?? params.q ?? 'a')
        return { q: String(q).slice(0, 80) }
      }
      case 'getAgentStats': {
        const agent = params.agent
        if (agent === 'all' && ctx.scopes.analytics === 'all') {
          return {}
        }
        return {}
      }
      case 'getCarrierStatus':
        return {}
      case 'getFinanceSnapshot':
        return {}
      default:
        return { preset, ...params }
    }
  }

  private async bumpStat(intentId: string, kind: 'hit' | 'denied') {
    const dayKey = this.tunisDayKey()
    await this.prisma.aiIntentStat.upsert({
      where: { intentId_dayKey: { intentId, dayKey } },
      create: {
        intentId,
        dayKey,
        hits: kind === 'hit' ? 1 : 0,
        denied: kind === 'denied' ? 1 : 0,
        thumbsUp: 0,
        thumbsDown: 0,
      },
      update:
        kind === 'hit'
          ? { hits: { increment: 1 } }
          : { denied: { increment: 1 } },
    })
  }

  private async recordUnmatched(message: string, locale: AnswerLang) {
    const { normalized } = normalizeIntentText(message)
    if (!normalized) return
    const key = normalized.slice(0, 240)
    await this.prisma.aiUnmatchedQuery.upsert({
      where: { normalized: key },
      create: {
        normalized: key,
        sampleText: message.trim().slice(0, 400),
        hitCount: 1,
        locale,
        lastSeenAt: new Date(),
      },
      update: {
        hitCount: { increment: 1 },
        sampleText: message.trim().slice(0, 400),
        locale,
        lastSeenAt: new Date(),
      },
    })
  }

  private tunisDayKey(d = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Tunis',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d)
  }
}

export function scopesForTest(role: MembershipRole | string): AiDataScopes {
  const r = String(role).toUpperCase()
  if (r === 'OWNER') {
    return {
      help: true,
      orders: 'all',
      clients: 'visible',
      productsStock: true,
      analytics: 'all',
      delivery: true,
      finance: true,
      salaries: true,
      settings: true,
      actions: false,
    }
  }
  if (r === 'TENANT_ADMIN') {
    return {
      help: true,
      orders: 'all',
      clients: 'visible',
      productsStock: true,
      analytics: 'all',
      delivery: true,
      finance: true,
      salaries: false,
      settings: true,
      actions: false,
    }
  }
  return {
    help: true,
    orders: 'mine',
    clients: 'masked',
    productsStock: true,
    analytics: 'mine',
    delivery: false,
    finance: false,
    salaries: false,
    settings: false,
    actions: false,
  }
}
