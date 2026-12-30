/**
 * Execution event protocol produced by python/pyvisual_runtime (see protocol.py).
 * These types are the contract between the Python runtime, the main process and the renderer.
 */

export type ScalarValue =
  | { t: 'none' }
  | { t: 'bool'; v: boolean }
  | { t: 'int'; v: number | string; big?: boolean }
  | { t: 'float'; v: number | string; special?: boolean }
  | { t: 'complex'; v: string }
  | { t: 'str'; v: string; len?: number; cut?: boolean }

export type RefValue = { t: 'ref'; id: string }
export type EncodedValue = ScalarValue | RefValue

export type HeapObject =
  | { k: 'list' | 'tuple' | 'set'; type: string; items: EncodedValue[]; len: number; cut?: boolean; attrs?: Attr[] }
  | { k: 'dict'; type: string; entries: [EncodedValue, EncodedValue][]; len: number; cut?: boolean; attrs?: Attr[] }
  | {
      k: 'function'
      type: string
      name: string
      params: string[]
      line?: number
      builtin?: boolean
      bound?: EncodedValue
    }
  | { k: 'class'; type: string; name: string; attrs: Attr[] }
  | { k: 'instance'; type: string; attrs: Attr[] }
  | { k: 'module'; type: string; name: string }
  | { k: 'other'; type: string; repr: string }
  | { k: 'elided'; type: string; why: 'depth' | 'count' }

export type Attr = [string, EncodedValue]

export interface FrameSnapshot {
  fid: number
  fn: string
  line: number
  module: boolean
  locals: [string, EncodedValue][]
}

export interface LoopSnapshot {
  line: number
  kind: 'for' | 'while'
  iter: number
  act: number
  atHeader: boolean
}

export type StepEventType = 'call' | 'line' | 'return' | 'exception'

export interface StepMessage {
  t: 'step'
  i: number
  ev: StepEventType
  line: number
  fn: string
  depth: number
  stack: FrameSnapshot[]
  objs: string[]
  heap: Record<string, HeapObject>
  out: number
  loops: LoopSnapshot[]
  ret?: EncodedValue
  exc?: { type: string; msg: string }
  serr?: string
}

export interface LoopInfo {
  line: number
  end: number
  bodyStart: number
  kind: 'for' | 'while'
  target?: string
  iter?: string
  cond?: string
}

export interface MetaMessage {
  t: 'meta'
  lines: number
  loops: LoopInfo[]
  lineKinds: Record<string, string[]>
}

export interface TracebackEntry {
  line: number
  fn: string
  text: string
}

export interface ErrorMessage {
  t: 'error'
  kind: 'syntax' | 'runtime' | 'internal'
  type: string
  msg: string
  line?: number | null
  col?: number | null
  endLine?: number | null
  endCol?: number | null
  text?: string
  traceback: TracebackEntry[]
  sandbox?: boolean
}

export interface SandboxReport {
  applied: string[]
  warnings: string[]
}

export type DoneStatus = 'ok' | 'exit' | 'exception' | 'memory_error' | 'syntax_error'

export type RuntimeMessage =
  | { t: 'ready'; python: string; executable: string; sandbox: SandboxReport }
  | MetaMessage
  | { t: 'out'; s: string }
  | { t: 'err'; s: string }
  | StepMessage
  | { t: 'input_request'; prompt: string }
  | { t: 'truncated'; what: 'steps' | 'output'; limit: number }
  | ErrorMessage
  | {
      t: 'done'
      status: DoneStatus
      duration: number
      steps: number
      exitCode?: number | null
      traceTruncated?: boolean
    }
  | { t: 'internal_error'; msg: string }

/** Events added by the main process around the Python process lifecycle. */
export type ProcessEndReason = 'completed' | 'stopped' | 'timeout' | 'output_limit' | 'crashed' | 'spawn_failed'

export type HostMessage =
  | { t: 'host_started'; runId: string; mode: ExecutionMode; python: string; runtimeKind: RuntimeKind }
  | { t: 'host_stderr'; s: string }
  | { t: 'host_exit'; reason: ProcessEndReason; code: number | null; detail?: string; wallMs: number }
  | { t: 'host_malformed'; sample: string }

export type ExecutionEvent = RuntimeMessage | HostMessage

export type ExecutionMode = 'run' | 'trace'
export type RuntimeKind = 'bundled' | 'system'

const RUNTIME_TYPES = new Set([
  'ready',
  'meta',
  'out',
  'err',
  'step',
  'input_request',
  'truncated',
  'error',
  'done',
  'internal_error'
])

/** Minimal structural validation of a decoded runtime message. */
export function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  if (!value || typeof value !== 'object') return false
  const t = (value as { t?: unknown }).t
  if (typeof t !== 'string' || !RUNTIME_TYPES.has(t)) return false
  const v = value as Record<string, unknown>
  switch (t) {
    case 'step':
      return (
        typeof v.i === 'number' &&
        typeof v.line === 'number' &&
        Array.isArray(v.stack) &&
        Array.isArray(v.objs) &&
        typeof v.heap === 'object' &&
        v.heap !== null
      )
    case 'out':
    case 'err':
      return typeof v.s === 'string'
    case 'error':
      return typeof v.type === 'string' && Array.isArray(v.traceback)
    case 'done':
      return typeof v.status === 'string'
    default:
      return true
  }
}
