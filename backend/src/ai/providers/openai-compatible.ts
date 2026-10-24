import {
  estimateTokens,
  type ProviderCompleteArgs,
  type ProviderMessage,
  type ProviderResponse,
} from './types'

type OpenAiMsg =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | {
      role: 'assistant'
      content: string | null
      tool_calls?: Array<{
        id: string
        type: 'function'
        function: { name: string; arguments: string }
      }>
    }
  | { role: 'tool'; tool_call_id: string; content: string }

export async function completeOpenAiCompatible(
  chatUrl: string,
  args: ProviderCompleteArgs,
  opts?: { maxTokensField?: 'max_tokens' | 'max_completion_tokens' },
): Promise<ProviderResponse> {
  const maxField = opts?.maxTokensField ?? 'max_completion_tokens'
  const messages = toOpenAiMessages(args.system, args.messages)
  const body: Record<string, unknown> = {
    model: args.model,
    temperature: args.temperature,
    messages,
    tools: args.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.input_schema,
      },
    })),
  }
  body[maxField] = args.maxOutputTokens

  const res = await fetch(chatUrl, {
    method: 'POST',
    signal: args.signal,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${args.apiKey}`,
    },
    body: JSON.stringify(body),
  })
  const json = (await res.json()) as {
    id?: string
    model?: string
    error?: { message?: string } | string
    usage?: { prompt_tokens?: number; completion_tokens?: number }
    choices?: Array<{
      finish_reason?: string
      message?: {
        content?: string | null
        tool_calls?: Array<{
          id: string
          function: { name: string; arguments: string }
        }>
      }
    }>
  }
  if (!res.ok) {
    const msg =
      typeof json.error === 'string'
        ? json.error
        : json.error?.message || `HTTP ${res.status}`
    throw new Error(msg)
  }
  const choice = json.choices?.[0]
  const content: ProviderResponse['content'] = []
  if (choice?.message?.content) {
    content.push({ type: 'text', text: choice.message.content })
  }
  for (const tc of choice?.message?.tool_calls ?? []) {
    let input: Record<string, unknown> = {}
    try {
      input = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>
    } catch {
      input = {}
    }
    content.push({
      type: 'tool_use',
      id: tc.id,
      name: tc.function.name,
      input,
    })
  }
  return {
    id: json.id || 'openai-compat',
    model: json.model || args.model,
    stop_reason: choice?.finish_reason ?? null,
    content,
    usage: {
      input_tokens:
        json.usage?.prompt_tokens ?? estimateTokens(JSON.stringify(messages)),
      output_tokens: json.usage?.completion_tokens ?? 0,
    },
  }
}

function toOpenAiMessages(system: string, messages: ProviderMessage[]): OpenAiMsg[] {
  const out: OpenAiMsg[] = [{ role: 'system', content: system }]
  for (const m of messages) {
    if (typeof m.content === 'string') {
      out.push({ role: m.role, content: m.content })
      continue
    }
    if (m.role === 'assistant') {
      const texts = m.content
        .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
        .map((c) => c.text)
        .join('\n')
      const toolUses = m.content.filter(
        (
          c,
        ): c is {
          type: 'tool_use'
          id: string
          name: string
          input: Record<string, unknown>
        } => c.type === 'tool_use',
      )
      out.push({
        role: 'assistant',
        content: texts || null,
        tool_calls: toolUses.map((t) => ({
          id: t.id,
          type: 'function' as const,
          function: { name: t.name, arguments: JSON.stringify(t.input ?? {}) },
        })),
      })
      continue
    }
    const results = m.content.filter(
      (
        c,
      ): c is { type: 'tool_result'; tool_use_id: string; content: string } =>
        c.type === 'tool_result',
    )
    if (results.length) {
      for (const r of results) {
        out.push({ role: 'tool', tool_call_id: r.tool_use_id, content: r.content })
      }
    } else {
      const text = m.content
        .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
        .map((c) => c.text)
        .join('\n')
      out.push({ role: 'user', content: text })
    }
  }
  return out
}
