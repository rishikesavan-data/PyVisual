/** Persisted application settings. Never contains source code or API keys. */

export type RuntimePreference = 'auto' | 'bundled' | 'system'
export type AiProviderKind = 'ollama' | 'openai-compatible'

export interface ExecutionLimits {
  /** Wall-clock timeout (seconds) while the program is not waiting for input. */
  timeoutSeconds: number
  /** CPU-time limit enforced by the OS job object (seconds). */
  cpuSeconds: number
  memoryMb: number
  maxOutputChars: number
  maxSteps: number
  maxDepth: number
  maxItems: number
  maxObjects: number
}

export interface Settings {
  runtime: {
    preference: RuntimePreference
    /** Selected system interpreter (absolute path) when preference is 'system'. */
    systemPath: string | null
  }
  limits: ExecutionLimits
  editor: {
    fontSize: number
    wordWrap: boolean
    minimap: boolean
    liveSyntaxCheck: boolean
  }
  ai: {
    provider: AiProviderKind
    ollama: { baseUrl: string; model: string }
    cloud: { label: string; baseUrl: string; model: string }
    temperature: number
  }
}

export const DEFAULT_SETTINGS: Settings = {
  runtime: { preference: 'auto', systemPath: null },
  limits: {
    timeoutSeconds: 10,
    cpuSeconds: 30,
    memoryMb: 512,
    maxOutputChars: 200_000,
    maxSteps: 5000,
    maxDepth: 8,
    maxItems: 60,
    maxObjects: 400
  },
  editor: { fontSize: 14, wordWrap: false, minimap: false, liveSyntaxCheck: true },
  ai: {
    provider: 'ollama',
    ollama: { baseUrl: 'http://127.0.0.1:11434', model: '' },
    cloud: { label: 'OpenAI-compatible', baseUrl: 'https://api.openai.com/v1', model: '' },
    temperature: 0.3
  }
}

export const LIMIT_BOUNDS: Record<keyof ExecutionLimits, [number, number]> = {
  timeoutSeconds: [1, 600],
  cpuSeconds: [1, 3600],
  memoryMb: [64, 8192],
  maxOutputChars: [1_000, 5_000_000],
  maxSteps: [100, 50_000],
  maxDepth: [2, 20],
  maxItems: [5, 500],
  maxObjects: [20, 2000]
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

function clamp(n: unknown, [lo, hi]: [number, number], fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback
  return Math.min(hi, Math.max(lo, Math.round(v)))
}

function str(v: unknown, fallback: string, max = 500): string {
  return typeof v === 'string' ? v.slice(0, max) : fallback
}

/** Merge an untrusted partial settings object onto a base, validating every field. */
export function mergeSettings(base: Settings, patch: unknown): Settings {
  const p = (patch && typeof patch === 'object' ? patch : {}) as DeepPartial<Settings>
  const rt = p.runtime ?? {}
  const lim = (p.limits ?? {}) as Partial<ExecutionLimits>
  const ed = p.editor ?? {}
  const ai = p.ai ?? {}
  const limits = { ...base.limits }
  for (const key of Object.keys(LIMIT_BOUNDS) as (keyof ExecutionLimits)[]) {
    if (key in lim) limits[key] = clamp(lim[key], LIMIT_BOUNDS[key], base.limits[key])
  }
  const pref = rt.preference
  return {
    runtime: {
      preference: pref === 'auto' || pref === 'bundled' || pref === 'system' ? pref : base.runtime.preference,
      systemPath:
        'systemPath' in rt
          ? typeof rt.systemPath === 'string' && rt.systemPath.length > 0
            ? rt.systemPath.slice(0, 1000)
            : null
          : base.runtime.systemPath
    },
    limits,
    editor: {
      fontSize: 'fontSize' in ed ? clamp(ed.fontSize, [9, 32], base.editor.fontSize) : base.editor.fontSize,
      wordWrap: typeof ed.wordWrap === 'boolean' ? ed.wordWrap : base.editor.wordWrap,
      minimap: typeof ed.minimap === 'boolean' ? ed.minimap : base.editor.minimap,
      liveSyntaxCheck: typeof ed.liveSyntaxCheck === 'boolean' ? ed.liveSyntaxCheck : base.editor.liveSyntaxCheck
    },
    ai: {
      provider: ai.provider === 'ollama' || ai.provider === 'openai-compatible' ? ai.provider : base.ai.provider,
      ollama: {
        baseUrl: str(ai.ollama?.baseUrl, base.ai.ollama.baseUrl),
        model: str(ai.ollama?.model, base.ai.ollama.model, 200)
      },
      cloud: {
        label: str(ai.cloud?.label, base.ai.cloud.label, 80),
        baseUrl: str(ai.cloud?.baseUrl, base.ai.cloud.baseUrl),
        model: str(ai.cloud?.model, base.ai.cloud.model, 200)
      },
      temperature:
        typeof ai.temperature === 'number' && Number.isFinite(ai.temperature)
          ? Math.min(2, Math.max(0, ai.temperature))
          : base.ai.temperature
    }
  }
}
