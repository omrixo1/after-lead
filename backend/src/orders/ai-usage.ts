export const AI_MAX_OUTPUT_TOKENS = 1200
export const AI_MAX_PROMPT_CHARS = 2000

export type AiUsage = { inputTokens: number; outputTokens: number; model: string }

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

export function capPrompt(prompt: string): string {
  return prompt.trim().slice(0, AI_MAX_PROMPT_CHARS)
}

export function usageFromResponse(
  body: { usage?: { input_tokens?: number; output_tokens?: number }; model?: string },
  fallbackInput: string,
  model: string,
): AiUsage {
  return {
    model: body.model || model,
    inputTokens: body.usage?.input_tokens ?? estimateTokens(fallbackInput),
    outputTokens: body.usage?.output_tokens ?? 0,
  }
}
