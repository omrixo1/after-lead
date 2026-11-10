import { Injectable } from '@nestjs/common'
import { AiMessageRole, MembershipRole } from '@prisma/client'

import { AI_MAX_HISTORY_MESSAGES, estimateTokens } from './ai.constants'
import { AiConversationService } from './ai-conversation.service'
import { AiLlmClient, type AnthropicMessage } from './ai-llm.client'
import { userAsksForPhone } from './ai-masking'
import { AiQuotaService } from './ai-quota.service'
import { estimateCostUsd } from './ai-cost'
import {
  scopeSummaryLabels,
  type AiDataScopes,
} from './ai-access.types'
import {
  AiToolsService,
  type AiEntityChip,
  type AiToolActor,
} from './ai-tools.service'
import { AiPlatformConfigService } from './ai-platform-config.service'
import { AiIntentsService } from './intents/ai-intents.service'
import { loadIntentLibrary } from './intents/intents.library'
import type { IntentReply } from './intents/intents.types'

export type ChatStreamEvent =
  | { type: 'meta'; conversationId: string }
  | { type: 'delta'; text: string }
  | {
      type: 'done'
      messageId: string
      content: string
      entities: AiEntityChip[]
      quota: Awaited<ReturnType<AiQuotaService['snapshot']>>
      intentId?: string | null
      fastPath?: boolean
      links?: Array<{ label: string; path: string }>
      followups?: Array<{ id: string; label: string }>
    }
  | { type: 'error'; message: string; code?: string }

@Injectable()
export class AiChatService {
  constructor(
    private readonly conversations: AiConversationService,
    private readonly tools: AiToolsService,
    private readonly llm: AiLlmClient,
    private readonly quota: AiQuotaService,
    private readonly intents: AiIntentsService,
    private readonly platform: AiPlatformConfigService,
  ) {}

  async chat(args: {
    tenantId: string
    userId: string
    role: MembershipRole | null
    permissions: string[]
    scopes: AiDataScopes
    firstName: string
    locale: 'fr' | 'en' | 'ar'
    pagePath?: string
    conversationId?: string | null
    message: string
    mentions?: Array<{ type: string; id: string; label: string }>
    signal?: AbortSignal
    onEvent: (ev: ChatStreamEvent) => void
  }) {
    const mentionPrefix =
      args.mentions && args.mentions.length
        ? `Mentions: ${args.mentions
            .map((m) => `${m.type}:${m.id} (${m.label})`)
            .join(', ')}\n\n`
        : ''
    const userContent = `${mentionPrefix}${args.message.trim()}`.slice(0, 8000)

    const reservation = await this.quota.reserve({
      tenantId: args.tenantId,
      userId: args.userId,
      estimate: this.quota.estimateReserveTokens(userContent.length),
    })

    let conversationId = args.conversationId ?? null
    let settled = false
    try {
      if (!conversationId) {
        const created = await this.conversations.create(
          args.tenantId,
          args.userId,
          this.draftTitle(args.message),
        )
        conversationId = created.id
      } else {
        await this.conversations.requireOwned(
          args.tenantId,
          args.userId,
          conversationId,
        )
      }

      args.onEvent({ type: 'meta', conversationId })

      await this.conversations.appendMessage({
        conversationId,
        tenantId: args.tenantId,
        userId: args.userId,
        role: AiMessageRole.USER,
        content: userContent,
        entities: (args.mentions as AiEntityChip[] | undefined) ?? null,
      })

      const history = await this.conversations.get(
        args.tenantId,
        args.userId,
        conversationId,
      )
      const recent = history.messages.slice(-AI_MAX_HISTORY_MESSAGES)

      const actor: AiToolActor = {
        tenantId: args.tenantId,
        userId: args.userId,
        role: args.role,
        permissions: args.permissions,
        scopes: args.scopes,
        locale: args.locale,
      }

      /** Fast-path intents — before any LLM call. */
      const intentReply = await this.intents.resolve({
        message: args.message,
        locale: args.locale,
        role: args.role,
        scopes: args.scopes,
        mentions: args.mentions,
        actor,
      })
      if (intentReply) {
        settled = await this.emitFastPath({
          args,
          conversationId,
          reservation,
          intentReply,
        })
        return
      }

      // No LLM key yet — friendly message, never a disabled screen or raw error.
      const runtime = await this.platform.resolveRuntimeConfig({
        requireEnabled: true,
      })
      if (!runtime.primary) {
        const lib = loadIntentLibrary()
        const lang = args.locale === 'en' ? 'en' : args.locale === 'ar' ? 'ar' : 'fr'
        const text =
          lib?.fallback?.no_provider_reply?.[lang] ||
          lib?.fallback?.no_provider_reply?.en ||
          (lang === 'en'
            ? 'Advanced answers will be available soon.'
            : lang === 'ar'
              ? 'الإجابات المتقدمة ستتوفر قريباً.'
              : 'Les réponses avancées seront bientôt disponibles.')
        settled = await this.emitFastPath({
          args,
          conversationId,
          reservation,
          intentReply: {
            intentId: null,
            score: 0,
            fastPath: true,
            text,
            links: [],
            followups: [],
            reason: 'unmatched',
          },
        })
        return
      }

      await this.intents.recordHit({
        intentId: null,
        kind: 'llm_fallback',
        score: 0,
        query: args.message,
      })

      const revealPhone =
        args.scopes.clients === 'visible' && userAsksForPhone(args.message)
      const toolDefs = this.tools.toolDefinitions(actor)

      const messages: AnthropicMessage[] = recent.map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }))

      let inputTokens = 0
      let outputTokens = 0
      const cited: AiEntityChip[] = []
      let finalText = ''
      const maxRounds = 6

      for (let round = 0; round < maxRounds; round++) {
        if (args.signal?.aborted) break
        const response = await this.llm.complete({
          tenantId: args.tenantId,
          locale: args.locale,
          firstName: args.firstName,
          role: args.role ?? 'AGENT',
          pagePath: args.pagePath,
          scopeSummary: scopeSummaryLabels(
            args.scopes,
            args.locale === 'en' ? 'en' : 'fr',
          ).join(' · '),
          messages,
          tools: toolDefs,
          signal: args.signal,
        })
        inputTokens += response.usage.input_tokens
        outputTokens += response.usage.output_tokens

        const toolUses = response.content.filter(
          (
            c,
          ): c is {
            type: 'tool_use'
            id: string
            name: string
            input: Record<string, unknown>
          } => c.type === 'tool_use',
        )
        const texts = response.content
          .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
          .map((c) => c.text)

        if (toolUses.length === 0) {
          finalText = texts.join('\n').trim() || '…'
          for (const chunk of this.chunk(finalText, 48)) {
            if (args.signal?.aborted) break
            args.onEvent({ type: 'delta', text: chunk })
          }
          break
        }

        messages.push({
          role: 'assistant',
          content: response.content,
        })

        const toolResults: Array<{
          type: 'tool_result'
          tool_use_id: string
          content: string
        }> = []

        for (const tool of toolUses) {
          const result = await this.tools.execute(
            actor,
            tool.name,
            tool.input ?? {},
            { revealPhone },
          )
          if (result.entities?.length) cited.push(...result.entities)
          toolResults.push({
            type: 'tool_result',
            tool_use_id: tool.id,
            content: JSON.stringify(result).slice(0, 12_000),
          })
        }

        messages.push({ role: 'user', content: toolResults })
      }

      if (!finalText) {
        finalText =
          args.locale === 'en'
            ? 'I could not complete the answer. Please try again.'
            : args.locale === 'ar'
              ? 'تعذّر إكمال الإجابة. حاول مرة أخرى.'
              : 'Je n’ai pas pu terminer la réponse. Réessayez.'
        args.onEvent({ type: 'delta', text: finalText })
      }

      const entities = this.mergeEntities([
        ...cited,
        ...this.parseEntityMarkers(finalText),
      ])

      const saved = await this.conversations.appendMessage({
        conversationId,
        tenantId: args.tenantId,
        userId: args.userId,
        role: AiMessageRole.ASSISTANT,
        content: finalText,
        entities,
      })

      if (!inputTokens && !outputTokens) {
        inputTokens = estimateTokens(userContent)
        outputTokens = estimateTokens(finalText)
      }

      await this.quota.settle({
        tenantId: args.tenantId,
        userId: args.userId,
        reservation,
        inputTokens,
        outputTokens,
        model: this.llm.model,
        messageCount: 1,
        estimatedCostUsd: estimateCostUsd({
          provider: this.llm.lastProvider,
          model: this.llm.model,
          inputTokens,
          outputTokens,
        }),
      })
      settled = true

      const quotaSnap = await this.quota.snapshot(args.tenantId, args.userId)
      args.onEvent({
        type: 'done',
        messageId: saved.id,
        content: finalText,
        entities,
        quota: quotaSnap,
      })
    } finally {
      if (!settled) {
        await this.quota.release({
          tenantId: args.tenantId,
          userId: args.userId,
          reservation,
        }).catch(() => undefined)
      }
    }
  }

  private async emitFastPath(opts: {
    args: Parameters<AiChatService['chat']>[0]
    conversationId: string
    reservation: Awaited<ReturnType<AiQuotaService['reserve']>>
    intentReply: IntentReply
  }): Promise<boolean> {
    const { args, conversationId, reservation, intentReply } = opts
    let finalText = intentReply.text
    if (intentReply.links?.length) {
      const linkLines = intentReply.links
        .map((l) => `- [${l.label}](${l.path})`)
        .join('\n')
      finalText = `${finalText}\n\n${linkLines}`
    }

    for (const chunk of this.chunk(finalText, 48)) {
      if (args.signal?.aborted) break
      args.onEvent({ type: 'delta', text: chunk })
    }

    const entities = this.mergeEntities([
      ...((intentReply.entities as AiEntityChip[] | undefined) ?? []),
      ...this.parseEntityMarkers(finalText),
    ])

    const saved = await this.conversations.appendMessage({
      conversationId,
      tenantId: args.tenantId,
      userId: args.userId,
      role: AiMessageRole.ASSISTANT,
      content: finalText,
      entities,
    })

    await this.intents.recordHit({
      messageId: saved.id,
      intentId: intentReply.intentId,
      kind:
        intentReply.reason === 'no_permission'
          ? 'denied'
          : intentReply.reason === 'unmatched'
            ? 'unmatched'
            : 'hit',
      score: intentReply.score,
      query: args.message,
    })

    // Fast-path: settle with near-zero token usage (no LLM).
    await this.quota.settle({
      tenantId: args.tenantId,
      userId: args.userId,
      reservation,
      inputTokens: 0,
      outputTokens: 0,
      model: 'intent-fast-path',
      messageCount: 1,
      estimatedCostUsd: 0,
    })

    const quotaSnap = await this.quota.snapshot(args.tenantId, args.userId)
    args.onEvent({
      type: 'done',
      messageId: saved.id,
      content: finalText,
      entities,
      quota: quotaSnap,
      intentId: intentReply.intentId,
      fastPath: true,
      links: intentReply.links,
      followups: intentReply.followups,
    })
    return true
  }

  private draftTitle(message: string): string {
    const t = message.trim().replace(/\s+/g, ' ')
    return t.slice(0, 48) || 'Nouvelle conversation'
  }

  private chunk(text: string, size: number): string[] {
    const out: string[] = []
    for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size))
    return out
  }

  private parseEntityMarkers(text: string): AiEntityChip[] {
    const re =
      /\[\[(order|product|customer|carrier|agent|help):([^:\]]+):([^\]]+)\]\]/g
    const out: AiEntityChip[] = []
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      out.push({
        type: m[1] as AiEntityChip['type'],
        id: m[2],
        label: m[3],
      })
    }
    return out
  }

  private mergeEntities(list: AiEntityChip[]): AiEntityChip[] {
    const map = new Map<string, AiEntityChip>()
    for (const e of list) map.set(`${e.type}:${e.id}`, e)
    return [...map.values()].slice(0, 20)
  }
}
