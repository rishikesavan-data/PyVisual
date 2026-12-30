import { describe, expect, it } from 'vitest'
import { variableRows, changeSummary } from '@renderer/services/python/variables'
import { loadFixture, stepIndex } from './fixtures'

describe('variable rows', () => {
  it('marks created, reassigned and deleted variables', () => {
    const { trace } = loadFixture('del_var')
    const afterX = stepIndex(trace, (s) => s.line === 2)
    expect(variableRows(trace, afterX).find((r) => r.name === 'x')?.status).toBe('new')
    const afterDel = stepIndex(trace, (s) => s.line === 4)
    const x = variableRows(trace, afterDel).find((r) => r.name === 'x')
    expect(x?.status).toBe('deleted')
    expect(x?.previous).toBe('1')
  })

  it('tracks reassignment with the previous value (while loop)', () => {
    const { trace } = loadFixture('while_loop')
    const i = stepIndex(trace, (s, idx) => idx > 3 && s.line === 3 && Object.fromEntries(s.stack[0].locals).count?.t === 'int' && (Object.fromEntries(s.stack[0].locals).count as { v: number }).v === 2)
    const row = variableRows(trace, i).find((r) => r.name === 'count')
    expect(row).toMatchObject({ status: 'changed', previous: '1', preview: '2', type: 'int', scopeKind: 'global' })
    expect(changeSummary(trace, i)).toContain('count → 2')
  })

  it('marks mutation of a shared object (not reassignment)', () => {
    const { trace } = loadFixture('references')
    const i = stepIndex(trace, (s) => s.line === 6)
    const rows = variableRows(trace, i)
    expect(rows.find((r) => r.name === 'a')?.status).toBe('mutated')
    expect(rows.find((r) => r.name === 'b')?.status).toBe('mutated')
  })

  it('shows local scope inside functions', () => {
    const { trace } = loadFixture('functions')
    const i = stepIndex(trace, (s) => s.ev === 'return' && s.fn === 'add')
    const rows = variableRows(trace, i)
    expect(rows.find((r) => r.name === 'result')).toMatchObject({ scopeKind: 'local', scope: 'add', preview: '30' })
  })
})
