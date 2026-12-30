/** Human-readable loop state for the loop visualizer, derived only from the trace. */
import type { LoopInfo } from '@shared/protocol'
import type { Trace } from './traceModel'

export interface LoopView {
  info: LoopInfo
  iteration: number
  total?: number
  act: number
  /** Outcome of the header check at this step, inferred from the following step. */
  check?: 'enter' | 'exit' | 'pending'
  /** True while the header line is being (re)evaluated: `iteration` counts completed iterations. */
  atHeader: boolean
  nested: number
}

export function loopViews(trace: Trace, index: number): LoopView[] {
  const step = trace.steps[index]
  if (!step || !trace.meta) return []
  const byLine = new Map(trace.meta.loops.map((l) => [l.line, l]))
  return step.loops
    .map((snap, nested): LoopView | null => {
      const info = byLine.get(snap.line)
      if (!info) return null
      let check: LoopView['check']
      if (step.ev === 'line' && step.line === snap.line) {
        check = 'pending'
        for (let j = index + 1; j < trace.length; j++) {
          const next = trace.steps[j]
          if (next.depth > step.depth) continue // a call made while evaluating the header
          check = next.depth === step.depth && next.line >= info.bodyStart && next.line <= info.end && next.line !== info.line ? 'enter' : 'exit'
          break
        }
      }
      return { info, iteration: snap.iter, total: trace.loopTotal(snap.act, index), act: snap.act, check, nested, atHeader: snap.atHeader }
    })
    .filter((v): v is LoopView => v !== null)
}

export function lineKinds(trace: Trace, line: number): string[] {
  return trace.meta?.lineKinds[String(line)] ?? []
}
