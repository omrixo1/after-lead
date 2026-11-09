import { describe, expect, it } from 'vitest'

/**
 * Continuity helpers — panel ↔ fullscreen path building.
 */
function fullscreenPath(conversationId?: string | null) {
  return conversationId ? `/app/ai/${conversationId}` : '/app/ai'
}

function shouldReopenPanelOnExit(fromFullscreen: boolean) {
  return fromFullscreen
}

describe('AI fullscreen routing continuity', () => {
  it('builds deep-linkable paths', () => {
    expect(fullscreenPath()).toBe('/app/ai')
    expect(fullscreenPath('abc')).toBe('/app/ai/abc')
  })

  it('reopens panel when leaving fullscreen', () => {
    expect(shouldReopenPanelOnExit(true)).toBe(true)
    expect(shouldReopenPanelOnExit(false)).toBe(false)
  })

  it('keeps conversation id across expand', () => {
    const panelConversationId = 'conv_123'
    const target = fullscreenPath(panelConversationId)
    expect(target).toContain(panelConversationId)
  })
})

describe('viz tile permission scoping (client hint)', () => {
  function financeBlocked(role: string | null, prompt: string) {
    const canFinance = role === 'OWNER' || role === 'TENANT_ADMIN'
    if (canFinance) return false
    return /finance|encaissement|dépense|salary|salaire/i.test(prompt)
  }

  it('blocks finance prompts for agents', () => {
    expect(financeBlocked('AGENT', 'Aperçu finance COD')).toBe(true)
    expect(financeBlocked('OWNER', 'Aperçu finance COD')).toBe(false)
    expect(financeBlocked('AGENT', 'Stock bas')).toBe(false)
  })
})
