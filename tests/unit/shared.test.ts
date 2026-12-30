import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, mergeSettings } from '@shared/settings'
import { isRuntimeMessage } from '@shared/protocol'

describe('settings validation', () => {
  it('clamps limits and rejects bad types', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, {
      limits: { timeoutSeconds: 99999, memoryMb: 'lots', maxSteps: 10 },
      runtime: { preference: 'evil' },
      editor: { fontSize: 3, wordWrap: 'yes' },
      ai: { provider: 'other', temperature: 7 }
    })
    expect(s.limits.timeoutSeconds).toBe(600)
    expect(s.limits.memoryMb).toBe(DEFAULT_SETTINGS.limits.memoryMb)
    expect(s.limits.maxSteps).toBe(100)
    expect(s.runtime.preference).toBe('auto')
    expect(s.editor.fontSize).toBe(9)
    expect(s.editor.wordWrap).toBe(false)
    expect(s.ai.provider).toBe('ollama')
    expect(s.ai.temperature).toBe(2)
  })

  it('never carries unknown fields such as source code', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { code: 'print(1)', editor: { code: 'x' } }) as unknown as Record<string, unknown>
    expect(JSON.stringify(s)).not.toContain('print(1)')
  })

  it('handles garbage input', () => {
    expect(mergeSettings(DEFAULT_SETTINGS, null)).toEqual(DEFAULT_SETTINGS)
    expect(mergeSettings(DEFAULT_SETTINGS, 'x')).toEqual(DEFAULT_SETTINGS)
  })
})

describe('protocol validation', () => {
  it('accepts well-formed messages and rejects malformed ones', () => {
    expect(isRuntimeMessage({ t: 'out', s: 'hi' })).toBe(true)
    expect(isRuntimeMessage({ t: 'out', s: 1 })).toBe(false)
    expect(isRuntimeMessage({ t: 'step', i: 0, line: 1, stack: [], objs: [], heap: {} })).toBe(true)
    expect(isRuntimeMessage({ t: 'step', i: 0 })).toBe(false)
    expect(isRuntimeMessage({ t: 'host_exit' })).toBe(false)
    expect(isRuntimeMessage(null)).toBe(false)
    expect(isRuntimeMessage('{"t":"out"}')).toBe(false)
  })
})
