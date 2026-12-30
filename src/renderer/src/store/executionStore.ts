/**
 * Execution state: the active run, console output and the captured trace.
 * Everything here is in memory only and is discarded with the session.
 */
import { create } from 'zustand'
import type { ExecEventBatch } from '@shared/ipc'
import type {
  ErrorMessage,
  ExecutionEvent,
  ExecutionMode,
  ProcessEndReason,
  RuntimeKind,
  SandboxReport
} from '@shared/protocol'
import { Trace } from '../services/python/traceModel'
import { continueBack, continueTo, stepBack, stepInto, stepOut, stepOver } from '../services/python/navigation'
import { useEditorStore } from './editorStore'

export type ExecStatus = 'idle' | 'starting' | 'running' | 'waiting_input' | 'finished' | 'failed' | 'stopped'

export interface ConsoleChunk {
  kind: 'out' | 'err' | 'input' | 'system'
  text: string
  /** Program-output character offset at which this chunk starts (out/err only). */
  offset: number
}

export interface RunInfo {
  python?: string
  executable?: string
  runtimeKind?: RuntimeKind
  sandbox?: SandboxReport
  durationMs?: number
  wallMs?: number
  endReason?: ProcessEndReason
  endDetail?: string
  exitStatus?: string
  exitCode?: number | null
  outputTruncated?: boolean
  traceTruncated?: boolean
  stepLimit?: number
  malformed: number
  hostStderr: string
}

const MAX_CONSOLE_CHARS = 2_000_000

interface ExecutionState {
  status: ExecStatus
  mode: ExecutionMode | null
  runId: string | null
  /** Code snapshot the current trace belongs to (in memory; used to detect stale traces). */
  tracedCode: string | null
  trace: Trace
  traceVersion: number
  current: number
  playing: boolean
  console: ConsoleChunk[]
  outputChars: number
  inputPrompt: string | null
  error: ErrorMessage | null
  info: RunInfo
  startError: string | null

  start(mode: ExecutionMode): Promise<void>
  stop(): Promise<void>
  restart(): Promise<void>
  sendInput(text: string): Promise<void>
  ingest(batch: ExecEventBatch): void
  goTo(index: number): void
  stepForward(): void
  stepBackward(): void
  stepInto(): void
  stepOver(): void
  stepOut(): void
  continue(): void
  continueBack(): void
  setPlaying(playing: boolean): void
  reset(): void
}

const emptyInfo = (): RunInfo => ({ malformed: 0, hostStderr: '' })

let pending: ExecEventBatch[] = []

export const useExecutionStore = create<ExecutionState>((set, get) => {
  const appendConsole = (kind: ConsoleChunk['kind'], text: string, state: Partial<ExecutionState>) => {
    const s = { ...get(), ...state }
    const list = (state.console ?? s.console).slice()
    const last = list[list.length - 1]
    const offset = s.outputChars
    if (last && last.kind === kind && kind !== 'input') list[list.length - 1] = { ...last, text: last.text + text }
    else list.push({ kind, text, offset })
    let total = list.reduce((n, c) => n + c.text.length, 0)
    while (total > MAX_CONSOLE_CHARS && list.length > 1) total -= list.shift()!.text.length
    state.console = list
    if (kind === 'out' || kind === 'err') state.outputChars = offset + text.length
  }

  const applyEvent = (ev: ExecutionEvent, patch: Partial<ExecutionState>, info: RunInfo): void => {
    const s = get()
    switch (ev.t) {
      case 'host_started':
        info.python = ev.python
        info.runtimeKind = ev.runtimeKind
        break
      case 'ready':
        info.python = ev.python
        info.executable = ev.executable
        info.sandbox = ev.sandbox
        patch.status = 'running'
        break
      case 'meta':
        s.trace.meta = ev
        break
      case 'out':
      case 'err':
        appendConsole(ev.t, ev.s, patch)
        break
      case 'step':
        s.trace.addStep(ev)
        break
      case 'input_request':
        patch.status = 'waiting_input'
        patch.inputPrompt = ev.prompt
        break
      case 'truncated':
        if (ev.what === 'output') info.outputTruncated = true
        else {
          info.traceTruncated = true
          info.stepLimit = ev.limit
          s.trace.truncated = true
        }
        break
      case 'error':
        patch.error = ev
        break
      case 'done':
        info.durationMs = ev.duration * 1000
        info.exitStatus = ev.status
        info.exitCode = ev.exitCode
        break
      case 'internal_error':
        info.hostStderr += ev.msg + '\n'
        break
      case 'host_stderr':
        info.hostStderr = (info.hostStderr + ev.s).slice(-20_000)
        break
      case 'host_malformed':
        info.malformed += 1
        break
      case 'host_exit': {
        info.endReason = ev.reason
        info.endDetail = ev.detail
        info.wallMs = ev.wallMs
        patch.inputPrompt = null
        const err = patch.error ?? s.error
        patch.status = ev.reason === 'stopped' ? 'stopped' : ev.reason === 'completed' && !err ? 'finished' : 'failed'
        const msg = endMessage(ev.reason, ev.detail, info)
        if (msg) appendConsole('system', msg, patch)
        break
      }
    }
  }

  return {
    status: 'idle',
    mode: null,
    runId: null,
    tracedCode: null,
    trace: new Trace(),
    traceVersion: 0,
    current: 0,
    playing: false,
    console: [],
    outputChars: 0,
    inputPrompt: null,
    error: null,
    info: emptyInfo(),
    startError: null,

    start: async (mode) => {
      const code = useEditorStore.getState().code
      pending = []
      set({
        status: 'starting',
        mode,
        runId: null,
        tracedCode: mode === 'trace' ? code : null,
        trace: new Trace(),
        traceVersion: 0,
        current: 0,
        playing: false,
        console: [],
        outputChars: 0,
        inputPrompt: null,
        error: null,
        info: emptyInfo(),
        startError: null
      })
      useEditorStore.getState().setDiagnostics('runtime', [])
      const res = await window.pyvisual.exec.start({ code, mode })
      if (!res.ok) {
        set({ status: 'failed', startError: res.error })
        return
      }
      set({ runId: res.runId })
      const queued = pending.filter((b) => b.runId === res.runId)
      pending = []
      for (const b of queued) get().ingest(b)
    },

    stop: async () => {
      set({ playing: false })
      await window.pyvisual.exec.stop()
    },

    restart: async () => {
      const mode = get().mode ?? 'run'
      await window.pyvisual.exec.stop()
      await get().start(mode)
    },

    sendInput: async (text) => {
      const { runId } = get()
      if (!runId) return
      const patch: Partial<ExecutionState> = { inputPrompt: null, status: 'running' }
      appendConsole('input', text + '\n', patch)
      set(patch)
      await window.pyvisual.exec.input(runId, text)
    },

    ingest: (batch) => {
      const s = get()
      if (!s.runId) {
        if (s.status === 'starting') pending.push(batch)
        return
      }
      if (batch.runId !== s.runId) return
      const patch: Partial<ExecutionState> = {}
      const info = { ...s.info }
      const stepsBefore = s.trace.length
      for (const ev of batch.events) applyEvent(ev, patch, info)
      patch.info = info
      if (s.trace.length !== stepsBefore) patch.traceVersion = s.traceVersion + 1
      const err = patch.error
      if (err && err.line) {
        useEditorStore.getState().setDiagnostics(err.kind === 'syntax' ? 'syntax' : 'runtime', [
          {
            line: err.line,
            col: err.col,
            endLine: err.endLine,
            endCol: err.endCol,
            message: `${err.type}: ${err.msg}`,
            source: err.kind === 'syntax' ? 'syntax' : 'runtime'
          }
        ])
      }
      set(patch)
    },

    goTo: (index) => {
      const { trace } = get()
      if (!trace.length) return
      set({ current: Math.max(0, Math.min(trace.length - 1, index)) })
    },
    stepForward: () => get().goTo(stepInto(get().trace.steps, get().current)),
    stepBackward: () => get().goTo(stepBack(get().trace.steps, get().current)),
    stepInto: () => get().goTo(stepInto(get().trace.steps, get().current)),
    stepOver: () => get().goTo(stepOver(get().trace.steps, get().current)),
    stepOut: () => get().goTo(stepOut(get().trace.steps, get().current)),
    continue: () => get().goTo(continueTo(get().trace.steps, get().current, useEditorStore.getState().breakpoints)),
    continueBack: () =>
      get().goTo(continueBack(get().trace.steps, get().current, useEditorStore.getState().breakpoints)),
    setPlaying: (playing) => set({ playing }),

    reset: () => {
      void window.pyvisual.exec.stop()
      pending = []
      set({
        status: 'idle',
        mode: null,
        runId: null,
        tracedCode: null,
        trace: new Trace(),
        traceVersion: 0,
        current: 0,
        playing: false,
        console: [],
        outputChars: 0,
        inputPrompt: null,
        error: null,
        info: emptyInfo(),
        startError: null
      })
      useEditorStore.getState().setDiagnostics('runtime', [])
    }
  }
})

export function endMessage(reason: ProcessEndReason, detail: string | undefined, info: RunInfo): string | null {
  switch (reason) {
    case 'completed': {
      const ms = info.durationMs
      const base = info.exitStatus === 'exit' ? `Program exited with code ${info.exitCode ?? 0}` : 'Program finished'
      return `\n[${base}${ms !== undefined ? ` in ${formatMs(ms)}` : ''}]\n`
    }
    case 'stopped':
      return '\n[Execution stopped]\n'
    case 'timeout':
      return '\n[Execution timed out — the program ran longer than the time limit. Is there an infinite loop?]\n'
    case 'output_limit':
      return '\n[Execution stopped — the program produced too much output]\n'
    case 'spawn_failed':
      return `\n[Could not start Python${detail ? `: ${detail}` : ''}]\n`
    case 'crashed':
      return `\n[${detail ?? 'Python exited unexpectedly'}]\n`
  }
}

export function formatMs(ms: number): string {
  return ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : ms < 1000 ? `${ms.toFixed(ms < 10 ? 1 : 0)} ms` : `${(ms / 1000).toFixed(2)} s`
}

/** Hook-free helper for components that only need to know if a program is live. */
export function isLive(status: ExecStatus): boolean {
  return status === 'starting' || status === 'running' || status === 'waiting_input'
}
