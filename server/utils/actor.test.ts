import { describe, expect, it } from 'vitest'
import { normalizeActor } from './actor'

describe('normalizeActor', () => {
  it('is null for the user (no header)', () => {
    expect(normalizeActor(undefined)).toBeNull()
    expect(normalizeActor('   ')).toBeNull()
  })

  it('decodes the percent-encoded name the MCP sends', () => {
    expect(normalizeActor(encodeURIComponent('agent/Projeto São'))).toBe('agent/Projeto São')
  })

  it('keeps a plain name and strips control chars and excess length', () => {
    expect(normalizeActor('claude\ncode')).toBe('claude code')
    expect(normalizeActor('x'.repeat(200))).toHaveLength(80)
    expect(normalizeActor('100%')).toBe('100%')
  })
})
