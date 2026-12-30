/**
 * Debugger-style navigation over a captured trace. Execution is recorded first
 * and then replayed; stepping backwards restores an earlier snapshot rather than
 * reversing the interpreter.
 */
import type { StepMessage } from '@shared/protocol'

export function stepInto(steps: StepMessage[], i: number): number {
  return Math.min(i + 1, steps.length - 1)
}

export function stepBack(_steps: StepMessage[], i: number): number {
  return Math.max(0, i - 1)
}

/** Next event in the current frame or a caller (skips over calls made from this line). */
export function stepOver(steps: StepMessage[], i: number): number {
  const cur = steps[i]
  if (!cur) return i
  const depth = cur.ev === 'call' ? cur.depth : cur.depth
  for (let j = i + 1; j < steps.length; j++) if (steps[j].depth <= depth) return j
  return steps.length - 1
}

/** First event after the current frame has returned. */
export function stepOut(steps: StepMessage[], i: number): number {
  const cur = steps[i]
  if (!cur) return i
  for (let j = i + 1; j < steps.length; j++) if (steps[j].depth < cur.depth) return j
  return steps.length - 1
}

/** Next line event on a breakpoint, or the last captured step. */
export function continueTo(steps: StepMessage[], i: number, breakpoints: ReadonlySet<number>): number {
  for (let j = i + 1; j < steps.length; j++) {
    const s = steps[j]
    if (s.ev === 'line' && breakpoints.has(s.line)) return j
  }
  return steps.length - 1
}

/** Previous breakpoint hit (reverse continue). */
export function continueBack(steps: StepMessage[], i: number, breakpoints: ReadonlySet<number>): number {
  for (let j = i - 1; j >= 0; j--) {
    const s = steps[j]
    if (s.ev === 'line' && breakpoints.has(s.line)) return j
  }
  return 0
}
