import type { AiProvider } from '@prisma/client'

import {
  estimateTokens,
  type AiProviderAdapter,
  type ProviderCompleteArgs,
  type ProviderMessage,
  type ProviderResponse,
  type ProviderTestResult,
} from './types'

const DEFAULT_MODELS = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-pro',
  'gemini-1.5-flash',
]

export class GoogleProvider implements AiProviderAdapter {
  readonly id = 'GOOGLE' as AiProvider
  readonly label = 'Google Gemini'
  readonly defaultModels = DEFAULT_MODELS

  async testConnection(apiKey: string, signal?: AbortSignal): Promise<ProviderTestResult> {
    try {
      const models = await this.listModels(apiKey, signal)
      return {
        ok: true,
        message: `Connexion OK — ${models.length} modèle(s) disponibles.`,
        models,
      }
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : 'Échec de connexion Google',
        models: [],
      }
    }
  }

  async listModels(apiKey: string, signal?: AbortSignal): Promise<string[]> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(url, { method: 'GET', signal })
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string }
      }
      throw new Error(body.error?.message || `Google HTTP ${res.status}`)
    }
    const body = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>
    }
    const ids = (body.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => (m.name || '').replace(/^models\//, ''))
      .filter((id) => id.startsWith('gemini'))
    return ids.length ? ids : [...DEFAULT_MODELS]
  }

  async complete(args: ProviderCompleteArgs): Promise<ProviderResponse> {
    const model = args.model.replace(/^models\//, '')
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(args.apiKey)}`
    const contents = this.toGeminiContents(args.messages)
    const res = await fetch(url, {
      method: 'POST',
      signal: args.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: args.system }] },
        contents,
        tools: args.tools.length
          ? [
              {
                functionDeclarations: args.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: t.input_schema,
                })),
              },
            ]
          : undefined,
        generationConfig: {
          temperature: args.temperature,
          maxOutputTokens: args.maxOutputTokens,
        },
      }),
    })
    const body = (await res.json()) as {
      error?: { message?: string }
      candidates?: Array<{
        content?: {
          parts?: Array<{
            text?: string
            functionCall?: { name: string; args?: Record<string, unknown> }
          }>
        }
        finishReason?: string
      }>
      usageMetadata?: {
        promptTokenCount?: number
        candidatesTokenCount?: number
      }
    }
    if (!res.ok) {
      throw new Error(body.error?.message || `Google HTTP ${res.status}`)
    }
    const parts = body.candidates?.[0]?.content?.parts ?? []
    const content: ProviderResponse['content'] = []
    let toolIdx = 0
    for (const p of parts) {
      if (p.text) content.push({ type: 'text', text: p.text })
      if (p.functionCall) {
        content.push({
          type: 'tool_use',
          id: `gemini_tool_${toolIdx++}`,
          name: p.functionCall.name,
          input: p.functionCall.args ?? {},
        })
      }
    }
    return {
      id: 'google',
      model,
      stop_reason: body.candidates?.[0]?.finishReason ?? null,
      content,
      usage: {
        input_tokens:
          body.usageMetadata?.promptTokenCount ??
          estimateTokens(JSON.stringify(contents)),
        output_tokens: body.usageMetadata?.candidatesTokenCount ?? 0,
      },
    }
  }

  private toGeminiContents(messages: ProviderMessage[]) {
    const out: Array<{ role: string; parts: Array<Record<string, unknown>> }> = []
    for (const m of messages) {
      if (typeof m.content === 'string') {
        out.push({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })
        continue
      }
      if (m.role === 'assistant') {
        const parts: Array<Record<string, unknown>> = []
        for (const c of m.content) {
          if (c.type === 'text') parts.push({ text: c.text })
          if (c.type === 'tool_use') {
            parts.push({
              functionCall: { name: c.name, args: c.input },
            })
          }
        }
        out.push({ role: 'model', parts })
        continue
      }
      const parts: Array<Record<string, unknown>> = []
      for (const c of m.content) {
        if (c.type === 'text') parts.push({ text: c.text })
        if (c.type === 'tool_result') {
          parts.push({
            functionResponse: {
              name: c.tool_use_id,
              response: { content: c.content },
            },
          })
        }
      }
      out.push({ role: 'user', parts })
    }
    return out
  }
}
