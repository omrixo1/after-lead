import { describe, expect, it } from 'vitest'

function greetingKey(hour: number) {
  if (hour < 12) return 'assistant.greeting.morning'
  if (hour < 18) return 'assistant.greeting.afternoon'
  return 'assistant.greeting.evening'
}

describe('ask-ai greeting', () => {
  it('choisit le créneau selon l’heure', () => {
    expect(greetingKey(9)).toBe('assistant.greeting.morning')
    expect(greetingKey(15)).toBe('assistant.greeting.afternoon')
    expect(greetingKey(21)).toBe('assistant.greeting.evening')
  })
})
