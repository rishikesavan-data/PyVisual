import { describe, expect, it } from 'vitest'
import { buildContext, buildMessages, numberedCode, SYSTEM_PROMPT, type TutorContextInput } from '@renderer/services/ai/contextBuilder'
import { loadFixture } from './fixtures'

function input(over: Partial<TutorContextInput>): TutorContextInput {
  return {
    mode: 'ask',
    question: '',
    code: 'x = 1\n',
    selection: '',
    cursorLine: 1,
    trace: null,
    traceMatchesCode: false,
    currentStep: 0,
    error: null,
    output: '',
    hintLevel: 0,
    ...over
  }
}

describe('AI context builder', () => {
  it('labels static code and states that no trace exists', () => {
    const ctx = buildContext(input({}))
    expect(ctx).toContain('[STATIC] Source code')
    expect(ctx).toContain('1 | x = 1')
    expect(ctx).toContain('No execution trace is available')
  })

  it('includes trace facts for the current step only when the trace matches the code', () => {
    const f = loadFixture('recursion')
    const deep = f.trace.steps.findIndex((s) => s.depth === 5)
    const ctx = buildContext(input({ mode: 'explain-recursion', code: f.code, trace: f.trace, traceMatchesCode: true, currentStep: deep }))
    expect(ctx).toContain('[TRACE] Call stack and variables')
    expect(ctx).toContain('factorial() at line')
    expect(ctx).toContain('n = 1')
    expect(ctx).toMatch(/factorial\(n=4\) \[called at step \d+\] → returned 24/)
    expect(ctx).toMatch(/ {6}factorial\(n=1\) \[called at step \d+\] → returned 1/)
    const stale = buildContext(input({ mode: 'explain-recursion', code: f.code + '#', trace: f.trace, traceMatchesCode: false }))
    expect(stale).toContain('out of date')
    expect(stale).not.toContain('n = 1')
  })

  it('reports shared references and errors', () => {
    const refs = loadFixture('references')
    const ctx = buildContext(input({ code: refs.code, trace: refs.trace, traceMatchesCode: true, currentStep: refs.trace.length - 1 }))
    expect(ctx).toContain('a and b refer to the same object')
    const ex = loadFixture('exception')
    const ectx = buildContext(input({ mode: 'find-errors', code: ex.code, trace: ex.trace, traceMatchesCode: true, currentStep: ex.trace.length - 1, error: ex.error }))
    expect(ectx).toContain('raised ZeroDivisionError: division by zero at line 4')
  })

  it('bounds the context size for large programs', () => {
    const big = Array.from({ length: 5000 }, (_, i) => `x${i} = ${i}`).join('\n')
    const text = numberedCode(big, 2500)
    expect(text.length).toBeLessThan(13_000)
    expect(text).toContain('x2499 = 2499')
    expect(text).toMatch(/^\[showing lines/)
  })

  it('escalates hints progressively', () => {
    expect(buildContext(input({ mode: 'hint', hintLevel: 1 }))).toContain('gentle nudge')
    expect(buildContext(input({ mode: 'hint', hintLevel: 3 }))).toContain('quite direct')
    expect(buildContext(input({ mode: 'hint', hintLevel: 1 }))).toContain('Do NOT reveal the full solution')
  })

  it('keeps history without old context blocks', () => {
    const msgs = buildMessages(
      [
        { role: 'user', content: 'What is x?' },
        { role: 'assistant', content: 'x is 1.' }
      ],
      input({ question: 'And y?' })
    )
    expect(msgs[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT })
    expect(msgs[1].content).toBe('What is x?')
    expect(msgs.at(-1)!.content).toContain('USER QUESTION: And y?')
    expect(msgs.filter((m) => m.role !== 'system' && m.content.includes('CONTEXT')).length).toBe(1)
    expect(SYSTEM_PROMPT).toMatch(/Never invent runtime values/)
  })
})
