import { AI_MAX_PROMPT_CHARS, capPrompt, estimateTokens, usageFromResponse } from './ai-usage'

describe('ai usage', () => {
  it('caps the prompt before it reaches the provider', () => {
    expect(capPrompt('x'.repeat(AI_MAX_PROMPT_CHARS + 500)).length).toBe(AI_MAX_PROMPT_CHARS)
  })

  it('reads provider usage and falls back to an estimate', () => {
    expect(
      usageFromResponse({ usage: { input_tokens: 10, output_tokens: 5 }, model: 'm1' }, 'abcd', 'fallback'),
    ).toEqual({ model: 'm1', inputTokens: 10, outputTokens: 5 })
    expect(usageFromResponse({}, 'abcd', 'fallback')).toEqual({
      model: 'fallback',
      inputTokens: 1,
      outputTokens: 0,
    })
    expect(estimateTokens('')).toBe(0)
  })
})