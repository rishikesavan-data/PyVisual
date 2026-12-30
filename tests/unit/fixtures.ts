import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ErrorMessage, MetaMessage, RuntimeMessage, StepMessage } from '@shared/protocol'
import { Trace } from '@renderer/services/python/traceModel'

export interface Fixture {
  code: string
  trace: Trace
  output: string
  error: ErrorMessage | null
}

/** Load a trace recorded from the real Python runtime (see python/tests/make_fixtures.py). */
export function loadFixture(name: string): Fixture {
  const raw = JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8')) as {
    code: string
    messages: RuntimeMessage[]
  }
  const trace = new Trace()
  let output = ''
  let error: ErrorMessage | null = null
  for (const m of raw.messages) {
    if (m.t === 'meta') trace.meta = m as MetaMessage
    else if (m.t === 'step') trace.addStep(m as StepMessage)
    else if (m.t === 'out') output += m.s
    else if (m.t === 'error') error = m
  }
  return { code: raw.code, trace, output, error }
}

export function stepIndex(trace: Trace, pred: (s: StepMessage, i: number) => boolean): number {
  const i = trace.steps.findIndex(pred)
  if (i < 0) throw new Error('step not found')
  return i
}
