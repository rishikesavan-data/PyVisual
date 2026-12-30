import { describe, expect, it } from 'vitest'
import { continueBack, continueTo, stepBack, stepInto, stepOut, stepOver } from '@renderer/services/python/navigation'
import { loadFixture, stepIndex } from './fixtures'

const { trace } = loadFixture('functions')
const steps = trace.steps

describe('navigation over a recorded trace', () => {
  const callLine = stepIndex(trace, (s) => s.ev === 'line' && s.line === 5)

  it('step into enters the function', () => {
    const next = steps[stepInto(steps, callLine)]
    expect(next.ev).toBe('call')
    expect(next.fn).toBe('add')
  })

  it('step over skips the call and lands on the next module line', () => {
    const j = stepOver(steps, callLine)
    expect(steps[j].depth).toBe(1)
    expect(steps[j].line).toBe(6)
  })

  it('step out leaves the current function', () => {
    const inside = stepIndex(trace, (s) => s.ev === 'line' && s.line === 2)
    const j = stepOut(steps, inside)
    expect(steps[j].depth).toBe(1)
  })

  it('step back restores the previous snapshot', () => {
    expect(stepBack(steps, 3)).toBe(2)
    expect(stepBack(steps, 0)).toBe(0)
  })

  it('continue stops at breakpoints and otherwise at the end', () => {
    const bp = new Set([3])
    const j = continueTo(steps, 0, bp)
    expect(steps[j].line).toBe(3)
    expect(continueTo(steps, j, bp)).toBe(steps.length - 1)
    expect(continueBack(steps, steps.length - 1, bp)).toBe(j)
  })
})
