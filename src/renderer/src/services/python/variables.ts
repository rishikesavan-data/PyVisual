/** Variable rows for the inspector, including change status relative to the previous step. */
import type { EncodedValue, FrameSnapshot, StepMessage } from '@shared/protocol'
import type { Trace } from './traceModel'
import { formatValue, typeName } from './format'

export type VarStatus = 'new' | 'changed' | 'mutated' | 'same' | 'deleted'

export interface VariableRow {
  key: string
  name: string
  scope: string
  scopeKind: 'local' | 'global'
  fid: number
  value: EncodedValue | null
  preview: string
  type: string
  status: VarStatus
  previous?: string
}

function sameEncoding(a: EncodedValue, b: EncodedValue): boolean {
  if (a.t === 'ref' || b.t === 'ref') return a.t === b.t && (a as { id: string }).id === (b as { id: string }).id
  return JSON.stringify(a) === JSON.stringify(b)
}

/** The frame snapshot with the same frame id in the previous step, if any. */
function previousFrame(prev: StepMessage | undefined, fid: number): FrameSnapshot | undefined {
  return prev?.stack.find((f) => f.fid === fid)
}

export function variableRows(trace: Trace, index: number, frames: 'top+global' | 'all' = 'top+global'): VariableRow[] {
  const step = trace.steps[index]
  if (!step) return []
  const prev = index > 0 ? trace.steps[index - 1] : undefined
  const resolve = trace.resolver(index)
  const resolvePrev = trace.resolver(index - 1)
  let stack = [...step.stack].reverse()
  if (frames === 'top+global') {
    const top = stack[0]
    stack = top && !top.module ? [top, stack[stack.length - 1]] : stack.slice(-1)
  }
  const rows: VariableRow[] = []
  for (const frame of stack) {
    if (!frame) continue
    const before = previousFrame(prev, frame.fid)
    const beforeMap = new Map(before?.locals ?? [])
    const scope = frame.module ? 'global' : frame.fn
    for (const [name, value] of frame.locals) {
      const old = beforeMap.get(name)
      let status: VarStatus = 'same'
      let previous: string | undefined
      if (!before || old === undefined) status = before ? 'new' : index === 0 ? 'new' : 'new'
      else if (!sameEncoding(old, value)) {
        status = 'changed'
        previous = formatValue(old, resolvePrev, 60)
      } else if (trace.mutatedAt(value, index)) {
        status = 'mutated'
        previous = formatValue(old, resolvePrev, 60)
      }
      // A frame seen for the first time (function just called) shows its args as new.
      rows.push({
        key: `${frame.fid}:${name}`,
        name,
        scope,
        scopeKind: frame.module ? 'global' : 'local',
        fid: frame.fid,
        value,
        preview: formatValue(value, resolve, 200),
        type: typeName(value, resolve),
        status,
        previous
      })
      beforeMap.delete(name)
    }
    if (before) {
      for (const [name, old] of beforeMap) {
        rows.push({
          key: `${frame.fid}:${name}:deleted`,
          name,
          scope,
          scopeKind: frame.module ? 'global' : 'local',
          fid: frame.fid,
          value: null,
          preview: '(deleted)',
          type: typeName(old, resolvePrev),
          status: 'deleted',
          previous: formatValue(old, resolvePrev, 60)
        })
      }
    }
  }
  return rows
}

/** Short "x: 1 → 2" summary of variable changes at a step (for the timeline). */
export function changeSummary(trace: Trace, index: number, max = 3): string {
  const rows = variableRows(trace, index).filter((r) => r.status !== 'same')
  const parts = rows.slice(0, max).map((r) =>
    r.status === 'deleted' ? `del ${r.name}` : r.status === 'new' ? `${r.name} = ${clip(r.preview)}` : `${r.name} → ${clip(r.preview)}`
  )
  if (rows.length > max) parts.push(`+${rows.length - max}`)
  return parts.join(', ')
}

function clip(s: string): string {
  return s.length > 24 ? s.slice(0, 23) + '…' : s
}
