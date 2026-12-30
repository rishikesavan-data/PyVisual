/** Typed IPC contract between preload (window.pyvisual) and the main process. */
import type { ExecutionEvent, ExecutionMode, RuntimeKind } from './protocol'
import type { DeepPartial, Settings } from './settings'

export const IPC = {
  runtimeList: 'runtime:list',
  runtimeRefresh: 'runtime:refresh',
  runtimeValidate: 'runtime:validate',
  runtimeBrowse: 'runtime:browse',
  execStart: 'exec:start',
  execStop: 'exec:stop',
  execInput: 'exec:input',
  execCheck: 'exec:check',
  execEvents: 'exec:events',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  aiStatus: 'ai:status',
  aiModels: 'ai:models',
  aiChat: 'ai:chat',
  aiCancel: 'ai:cancel',
  aiChunk: 'ai:chunk',
  aiSetKey: 'ai:set-key',
  aiClearKey: 'ai:clear-key',
  appInfo: 'app:info',
  openExternal: 'app:open-external'
} as const

export interface PythonInterpreter {
  path: string
  version: string
  kind: RuntimeKind
  source: string
  compatible: boolean
  problem?: string
}

export interface RuntimeState {
  interpreters: PythonInterpreter[]
  /** The interpreter that will be used for the next run, if any. */
  active: PythonInterpreter | null
  bundledAvailable: boolean
  bundledPath: string
  isPackaged: boolean
  message?: string
}

export interface ExecStartRequest {
  code: string
  mode: ExecutionMode
}

export type ExecStartResult = { ok: true; runId: string } | { ok: false; error: string }

export interface SyntaxCheckResult {
  ok: boolean
  error?: { msg: string; line: number | null; col: number | null; endLine: number | null; endCol: number | null }
  unavailable?: boolean
}

export interface ExecEventBatch {
  runId: string
  events: ExecutionEvent[]
}

export type ChatRole = 'system' | 'user' | 'assistant'
export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface AiChatRequest {
  requestId: string
  messages: ChatMessage[]
  /** Must be true for cloud providers: the user explicitly confirmed sending code. */
  cloudConsent: boolean
}

export type AiChunk =
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'done' }
  | { requestId: string; type: 'error'; error: string; code: AiErrorCode }

export type AiErrorCode =
  | 'not_running'
  | 'no_model'
  | 'model_missing'
  | 'auth'
  | 'rate_limit'
  | 'network'
  | 'bad_config'
  | 'consent_required'
  | 'cancelled'
  | 'server'

export interface AiStatus {
  provider: Settings['ai']['provider']
  /** true when inference happens on this machine (Ollama, or a loopback OpenAI-compatible server). */
  local: boolean
  ready: boolean
  model: string
  hasApiKey: boolean
  detail: string
}

export interface AiModelList {
  ok: boolean
  models: string[]
  error?: string
}

export interface AppInfo {
  version: string
  platform: string
  isPackaged: boolean
  electron: string
  credentialEncryption: boolean
}

export interface PyVisualApi {
  runtime: {
    list(): Promise<RuntimeState>
    refresh(): Promise<RuntimeState>
    validate(path: string): Promise<PythonInterpreter>
    browse(): Promise<string | null>
  }
  exec: {
    start(req: ExecStartRequest): Promise<ExecStartResult>
    stop(): Promise<void>
    input(runId: string, text: string): Promise<boolean>
    check(code: string): Promise<SyntaxCheckResult>
    onEvents(listener: (batch: ExecEventBatch) => void): () => void
  }
  settings: {
    get(): Promise<Settings>
    update(patch: DeepPartial<Settings>): Promise<Settings>
  }
  ai: {
    status(): Promise<AiStatus>
    models(): Promise<AiModelList>
    chat(req: AiChatRequest): Promise<void>
    cancel(requestId: string): Promise<void>
    onChunk(listener: (chunk: AiChunk) => void): () => void
    setKey(key: string): Promise<{ ok: boolean; error?: string }>
    clearKey(): Promise<void>
  }
  app: {
    info(): Promise<AppInfo>
    openExternal(url: string): Promise<void>
  }
}
