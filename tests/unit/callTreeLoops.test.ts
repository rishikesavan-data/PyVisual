import { describe, expect, it } from 'vitest'
import { buildCallTree, countCalls, hasRecursion } from '@renderer/services/python/callTree'
import { loopViews } from '@renderer/services/python/loops'
import { formatValue } from '@renderer/services/python/format'
import { loadFixture, stepIndex } from './fixtures'

describe('call tree', () => {
  const { trace } = loadFixture('recursion')

  it('reconstructs recursive calls and return values', () => {
    const tree = buildCallTree(trace, trace.length - 1)
    expect(countCalls(tree)).toBe(4)
    expect(hasRecursion(tree)).toBe(true)
    const chain: string[] = []
    let node = tree[0]
    while (node) {
      chain.push(`${formatValue(node.args[0][1], () => undefined)}->${formatValue(node.ret!, () => undefined)}`)
      node = node.children[0]
    }
    expect(chain).toEqual(['4->24', '3->6', '2->2', '1->1'])
  })

  it('shows calls still running mid-execution', () => {
    const deepest = stepIndex(trace, (s) => s.depth === 5)
    const tree = buildCallTree(trace, deepest)
    expect(tree[0].active).toBe(true)
    expect(tree[0].ret).toBeUndefined()
  })
})

describe('loop views', () => {
  it('counts nested loop iterations and knows totals', () => {
    const { trace } = loadFixture('nested_loops')
    const printSteps = trace.steps.map((s, i) => (s.line === 3 ? i : -1)).filter((i) => i >= 0)
    expect(printSteps).toHaveLength(6)
    const v = loopViews(trace, printSteps[3])
    expect(v.map((l) => [l.info.kind, l.iteration, l.total])).toEqual([
      ['for', 2, 3],
      ['for', 2, 2]
    ])
  })

  it('infers while-condition outcomes from the next step', () => {
    const { trace } = loadFixture('while_loop')
    const headers = trace.steps.map((s, i) => (s.line === 3 ? i : -1)).filter((i) => i >= 0)
    const checks = headers.map((i) => loopViews(trace, i)[0]?.check)
    expect(checks).toEqual(['enter', 'enter', 'enter', 'enter', 'exit'])
    expect(loopViews(trace, headers[0])[0].info.cond).toBe('count < 4')
  })
})
