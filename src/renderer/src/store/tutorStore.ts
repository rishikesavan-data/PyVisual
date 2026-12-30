/** AI tutor conversation (in memory only). AI requests are only ever sent from an explicit user action. */
import { create } from 'zustand'
import type { AiChunk, AiStatus } from '@shared/ipc'
import { buildMessages, MODE_LABELS, type TurnRecord, type TutorMode } from '../services/ai/contextBuilder'
import { useEditorStore } from './editorStore'
import { useExecutionStore } from './executionStore'

export interface TutorMessage {
  id: string
  role: 'user' | 'assistant'
  mode: TutorMode
  content: string
  status: 'streaming' | 'done' | 'error' | 'cancelled'
  /** What execution facts were attached (shown to the user for transparency). */
  contextNote?: string
  provider?: string
  local?: boolean
}

interface PendingCloud {
  mode: TutorMode
  question: string
}

interface TutorState {
  messages: TutorMessage[]
  status: AiStatus | null
  statusLoading: boolean
  activeRequest: string | null
  hintLevel: number
  /** Session-scoped consent for sending code to the configured cloud provider. */
  cloudConsent: boolean
  pendingCloud: PendingCloud | null
  refreshStatus(): Promise<void>
  ask(mode: TutorMode, question?: string): Promise<void>
  confirmCloud(allow: boolean): void
  cancel(): void
  clear(): void
  onChunk(chunk: AiChunk): void
}

let counter = 0
const nextId = (): string => `m${Date.now().toString(36)}${(counter++).toString(36)}`

export function consoleTextUpTo(chars: number | null): string {
  const chunks = useExecutionStore.getState().console
  let out = ''
  for (const c of chunks) {
    if (c.kind !== 'out' && c.kind !== 'err' && c.kind !== 'input') continue
    if (chars !== null && c.kind !== 'input' && c.offset >= chars) break
    out += chars !== null && c.kind !== 'input' ? c.text.slice(0, Math.max(0, chars - c.offset)) : c.text
  }
  return out
}

export const useTutorStore = create<TutorState>((set, get) => ({
  messages: [],
  status: null,
  statusLoading: false,
  activeRequest: null,
  hintLevel: 0,
  cloudConsent: false,
  pendingCloud: null,

  refreshStatus: async () => {
    set({ statusLoading: true })
    try {
      set({ status: await window.pyvisual.ai.status() })
    } catch {
      set({ status: null })
    } finally {
      set({ statusLoading: false })
    }
  },

  ask: async (mode, question = '') => {
    if (get().activeRequest) return
    await get().refreshStatus()
    const status = get().status
    if (status && !status.local && !get().cloudConsent) {
      set({ pendingCloud: { mode, question } })
      return
    }
    const editor = useEditorStore.getState()
    const exec = useExecutionStore.getState()
    const hintLevel = mode === 'hint' ? get().hintLevel + 1 : get().hintLevel
    const traceMatchesCode = exec.tracedCode !== null && exec.tracedCode === editor.code
    const hasTrace = exec.trace.length > 0 && traceMatchesCode
    const step = hasTrace ? exec.trace.steps[exec.current] : undefined
    const input = {
      mode,
      question,
      code: editor.code,
      selection: editor.selection,
      cursorLine: editor.cursorLine,
      trace: exec.trace.length ? exec.trace : null,
      traceMatchesCode,
      currentStep: exec.current,
      error: exec.error,
      output: consoleTextUpTo(hasTrace && step ? step.out : null),
      hintLevel
    }
    const history: TurnRecord[] = get()
      .messages.filter((m) => m.status === 'done')
      .map((m) => ({ role: m.role, content: m.content }))
    const messages = buildMessages(history, input)
    const requestId = nextId()
    const contextNote = hasTrace
      ? `Code + execution trace (step ${exec.current}, line ${step?.line})`
      : exec.trace.length && !traceMatchesCode
        ? 'Code only (trace is out of date)'
        : 'Code only (no trace yet)'
    set((s) => ({
      hintLevel,
      activeRequest: requestId,
      messages: [
        ...s.messages,
        {
          id: nextId(),
          role: 'user',
          mode,
          content: question.trim() || MODE_LABELS[mode],
          status: 'done',
          contextNote: contextNote + (exec.error ? ' + error' : '') + (editor.selection.trim() ? ' + selection' : '')
        },
        {
          id: requestId,
          role: 'assistant',
          mode,
          content: '',
          status: 'streaming',
          provider: status?.detail,
          local: status?.local
        }
      ]
    }))
    try {
      await window.pyvisual.ai.chat({ requestId, messages, cloudConsent: get().cloudConsent })
    } catch (err) {
      get().onChunk({ requestId, type: 'error', error: (err as Error).message, code: 'server' })
    }
  },

  confirmCloud: (allow) => {
    const pending = get().pendingCloud
    set({ pendingCloud: null, cloudConsent: allow ? true : get().cloudConsent })
    if (allow && pending) void get().ask(pending.mode, pending.question)
  },

  cancel: () => {
    const id = get().activeRequest
    if (id) void window.pyvisual.ai.cancel(id)
  },

  clear: () => {
    get().cancel()
    set({ messages: [], hintLevel: 0, activeRequest: null })
  },

  onChunk: (chunk) => {
    set((s) => {
      const messages = s.messages.map((m) => {
        if (m.id !== chunk.requestId) return m
        if (chunk.type === 'delta') return { ...m, content: m.content + chunk.text }
        if (chunk.type === 'done') return { ...m, status: 'done' as const }
        return {
          ...m,
          status: chunk.code === 'cancelled' ? ('cancelled' as const) : ('error' as const),
          content: m.content + (m.content ? '\n\n' : '') + (chunk.code === 'cancelled' ? '' : chunk.error)
        }
      })
      return { messages, activeRequest: chunk.type === 'delta' ? s.activeRequest : s.activeRequest === chunk.requestId ? null : s.activeRequest }
    })
  }
}))
