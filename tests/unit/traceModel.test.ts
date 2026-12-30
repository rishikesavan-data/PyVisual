import { describe, expect, it } from 'vitest'
import { HeapStore } from '@renderer/services/python/traceModel'
import { formatValue, pyStr, shortId } from '@renderer/services/python/format'
import { loadFixture, stepIndex } from './fixtures'

describe('HeapStore', () => {
  it('reconstructs object versions at any step with binary search', () => {
    const h = new HeapStore()
    h.apply(0, { a: { k: 'list', type: 'list', items: [], len: 0 } })
    h.apply(5, { a: { k: 'list', type: 'list', items: [{ t: 'int', v: 1 }], len: 1 } })
    h.apply(9, { a: { k: 'list', type: 'list', items: [{ t: 'int', v: 1 }, { t: 'int', v: 2 }], len: 2 } })
    expect(h.get('a', 0)).toMatchObject({ len: 0 })
    expect(h.get('a', 4)).toMatchObject({ len: 0 })
    expect(h.get('a', 5)).toMatchObject({ len: 1 })
    expect(h.get('a', 100)).toMatchObject({ len: 2 })
    expect(h.get('missing', 3)).toBeUndefined()
    expect(h.changedAt('a', 5)).toBe(true)
    expect(h.changedAt('a', 6)).toBe(false)
    expect(h.firstSeen('a')).toBe(0)
  })
})

describe('Trace from a real run (mutable references)', () => {
  const { trace } = loadFixture('references')

  it('stores heap deltas, not copies, per step', () => {
    expect(trace.steps.every((s) => Object.keys(s.heap).length === 0)).toBe(true)
    expect(trace.heap.objectCount).toBe(1)
  })

  it('shows both names referencing one list and detects the mutation', () => {
    const last = trace.length - 1
    const g = Object.fromEntries(trace.steps[last].stack[0].locals)
    expect(g.a).toEqual(g.b)
    const resolve = trace.resolver(last)
    expect(formatValue(g.a, resolve)).toBe('[1, 2, 3, 4]')
    const appendDone = stepIndex(trace, (s) => s.line === 6)
    expect(trace.mutatedAt(g.a, appendDone)).toBe(true)
    expect(formatValue(g.a, trace.resolver(appendDone - 1))).toBe('[1, 2, 3]')
  })
})

describe('format', () => {
  it('renders Python literals', () => {
    expect(pyStr("it's")).toBe('"it\'s"')
    expect(pyStr('a\nb')).toBe("'a\\nb'")
    expect(formatValue({ t: 'float', v: 2 }, () => undefined)).toBe('2.0')
    expect(formatValue({ t: 'none' }, () => undefined)).toBe('None')
    expect(formatValue({ t: 'bool', v: true }, () => undefined)).toBe('True')
  })

  it('handles cycles', () => {
    const obj = { k: 'list' as const, type: 'list', items: [{ t: 'ref' as const, id: '1' }], len: 1 }
    expect(formatValue({ t: 'ref', id: '1' }, () => obj)).toBe('[[...]]')
  })

  it('formats ids compactly', () => {
    expect(shortId('140234567890')).toMatch(/^0x[0-9a-f]+$/)
  })
})
