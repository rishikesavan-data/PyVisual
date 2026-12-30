import { useEffect, useState } from 'react'
import { X, Cpu, Gauge, Code2, Bot, Shield, RefreshCw, FolderOpen, Check, Package, CircleAlert, KeyRound, Loader2 } from 'lucide-react'
import type { AiModelList, AppInfo } from '@shared/ipc'
import { LIMIT_BOUNDS, type ExecutionLimits, type RuntimePreference } from '@shared/settings'
import { useLayoutStore } from '../../store/layoutStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useTutorStore } from '../../store/tutorStore'
import { Badge, cx } from '../common/ui'

type Section = 'runtime' | 'limits' | 'editor' | 'ai' | 'privacy'

const SECTIONS: { id: Section; label: string; icon: typeof Cpu }[] = [
  { id: 'runtime', label: 'Python Runtime', icon: Cpu },
  { id: 'limits', label: 'Execution Limits', icon: Gauge },
  { id: 'editor', label: 'Editor', icon: Code2 },
  { id: 'ai', label: 'AI Tutor', icon: Bot },
  { id: 'privacy', label: 'Privacy & Security', icon: Shield }
]

export function SettingsDialog(): React.JSX.Element | null {
  const open = useLayoutStore((s) => s.settingsOpen)
  const setOpen = useLayoutStore((s) => s.setSettingsOpen)
  const [section, setSection] = useState<Section>('runtime')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="Settings" onMouseDown={() => setOpen(false)}>
      <div
        className="flex h-[min(640px,90vh)] w-[min(900px,92vw)] overflow-hidden rounded-lg border border-line bg-panel shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        data-testid="settings-dialog"
      >
        <nav className="flex w-52 shrink-0 flex-col gap-0.5 border-r border-line bg-app p-2">
          <p className="px-2 py-2 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">Settings</p>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={cx(
                'flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px]',
                section === s.id ? 'bg-panel-3 text-fg' : 'text-fg-muted hover:text-fg'
              )}
            >
              <s.icon size={14} /> {s.label}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-11 shrink-0 items-center border-b border-line px-5">
            <h2 className="text-[14px] font-semibold">{SECTIONS.find((s) => s.id === section)?.label}</h2>
            <button type="button" onClick={() => setOpen(false)} className="ml-auto rounded p-1 text-fg-muted hover:bg-panel-3 hover:text-fg" aria-label="Close settings">
              <X size={16} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-auto p-5">
            {section === 'runtime' && <RuntimeSection />}
            {section === 'limits' && <LimitsSection />}
            {section === 'editor' && <EditorSection />}
            {section === 'ai' && <AiSection />}
            {section === 'privacy' && <PrivacySection />}
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }): React.JSX.Element {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-[12px] font-medium text-fg">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-relaxed text-fg-subtle">{hint}</span>}
    </label>
  )
}

const inputCls = 'h-8 w-full rounded-md border border-line bg-panel-2 px-2 text-[12.5px] text-fg outline-none focus:border-accent/60'

function RuntimeSection(): React.JSX.Element {
  const settings = useSettingsStore((s) => s.settings)
  const runtime = useSettingsStore((s) => s.runtime)
  const loading = useSettingsStore((s) => s.runtimeLoading)
  const { update, refreshRuntime } = useSettingsStore.getState()
  const pref = settings.runtime.preference
  const [customError, setCustomError] = useState<string | null>(null)

  const choose = (p: RuntimePreference, systemPath?: string | null): void => {
    void update({ runtime: { preference: p, ...(systemPath !== undefined ? { systemPath } : {}) } })
  }
  const browse = async (): Promise<void> => {
    const path = await window.pyvisual.runtime.browse()
    if (!path) return
    const probe = await window.pyvisual.runtime.validate(path)
    if (!probe.compatible) {
      setCustomError(probe.problem ?? 'This interpreter cannot be used.')
      return
    }
    setCustomError(null)
    choose('system', probe.path)
  }

  const prefs: { id: RuntimePreference; title: string; desc: string }[] = [
    {
      id: 'auto',
      title: 'Automatic',
      desc: runtime?.isPackaged
        ? 'Use the bundled Python. Fall back to an installed interpreter if it is missing.'
        : 'Development build: use the best installed Python, then the bundled one if present.'
    },
    { id: 'bundled', title: 'Bundled Python', desc: 'Use the Python runtime that ships with PyVisual. Works without installing Python.' },
    { id: 'system', title: 'System Python', desc: 'Use an interpreter installed on this computer.' }
  ]

  return (
    <div data-testid="runtime-settings">
      <div className="mb-4 rounded-md border border-line bg-panel-2 p-3 text-[12px]">
        <p className="text-fg-subtle">Active interpreter</p>
        {runtime?.active ? (
          <p className="mt-1 flex items-center gap-2 font-mono text-fg" data-testid="active-interpreter">
            {runtime.active.kind === 'bundled' ? <Package size={13} className="text-accent" /> : <Cpu size={13} className="text-accent" />}
            Python {runtime.active.version} · {runtime.active.kind} · <span className="truncate text-fg-muted">{runtime.active.path}</span>
          </p>
        ) : (
          <p className="mt-1 text-danger">None available</p>
        )}
        {runtime?.message && (
          <p className="mt-1 flex items-center gap-1.5 text-warn">
            <CircleAlert size={12} /> {runtime.message}
          </p>
        )}
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2">
        {prefs.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => choose(p.id)}
            disabled={p.id === 'bundled' && !runtime?.bundledAvailable}
            className={cx(
              'rounded-md border p-3 text-left transition-colors disabled:opacity-40',
              pref === p.id ? 'border-accent/60 bg-accent/5' : 'border-line hover:border-line-strong'
            )}
            data-testid={`runtime-pref-${p.id}`}
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium">
              {pref === p.id && <Check size={13} className="text-accent" />} {p.title}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">
              {p.id === 'bundled' && !runtime?.bundledAvailable ? 'Not included in this build.' : p.desc}
            </p>
          </button>
        ))}
      </div>

      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-[12px] font-semibold">Detected interpreters</h3>
        <button type="button" onClick={() => void refreshRuntime(true)} className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[12px] text-fg-muted hover:text-fg">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Rescan
        </button>
        <button type="button" onClick={() => void browse()} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[12px] text-fg-muted hover:text-fg">
          <FolderOpen size={12} /> Browse…
        </button>
      </div>
      {customError && <p className="mb-2 text-[12px] text-danger">{customError}</p>}
      <div className="overflow-hidden rounded-md border border-line">
        {(runtime?.interpreters ?? []).length === 0 && <p className="p-3 text-[12px] text-fg-subtle">{loading ? 'Scanning…' : 'No interpreters found.'}</p>}
        {runtime?.interpreters.map((i) => {
          const selected = runtime.active?.path === i.path
          return (
            <button
              key={i.path}
              type="button"
              disabled={!i.compatible}
              onClick={() => (i.kind === 'bundled' ? choose('bundled') : choose('system', i.path))}
              className={cx(
                'flex w-full items-center gap-3 border-b border-line px-3 py-2 text-left last:border-0 disabled:cursor-not-allowed',
                selected ? 'bg-accent/5' : 'hover:bg-panel-2'
              )}
            >
              <span className="w-4">{selected && <Check size={14} className="text-accent" />}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[12.5px]">
                  Python {i.version || '?'}
                  <Badge tone={i.kind === 'bundled' ? 'accent' : 'default'}>{i.kind}</Badge>
                  <span className="text-[11px] text-fg-subtle">{i.source}</span>
                </p>
                <p className="truncate font-mono text-[11px] text-fg-muted">{i.path}</p>
                {i.problem && <p className="text-[11px] text-danger">{i.problem}</p>}
              </div>
            </button>
          )
        })}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-fg-subtle">
        PyVisual only runs interpreters to check their version and to execute your programs. It never installs packages or changes an existing Python installation.
      </p>
    </div>
  )
}

const LIMIT_FIELDS: { key: keyof ExecutionLimits; label: string; hint: string }[] = [
  { key: 'timeoutSeconds', label: 'Time limit (seconds)', hint: 'Wall-clock limit. The clock pauses while the program waits for input().' },
  { key: 'cpuSeconds', label: 'CPU time limit (seconds)', hint: 'Enforced by the OS (Windows Job Object).' },
  { key: 'memoryMb', label: 'Memory limit (MB)', hint: 'Allocations beyond this raise MemoryError.' },
  { key: 'maxOutputChars', label: 'Maximum output (characters)', hint: 'Further output is discarded.' },
  { key: 'maxSteps', label: 'Maximum recorded steps (Debug)', hint: 'Recording stops after this many steps. The program keeps running.' },
  { key: 'maxDepth', label: 'Snapshot nesting depth', hint: 'How deep nested objects are captured.' },
  { key: 'maxItems', label: 'Items captured per collection', hint: 'Large lists and dictionaries are shortened.' },
  { key: 'maxObjects', label: 'Objects captured per step', hint: '' }
]

function LimitsSection(): React.JSX.Element {
  const limits = useSettingsStore((s) => s.settings.limits)
  const update = useSettingsStore((s) => s.update)
  return (
    <div className="grid grid-cols-2 gap-x-6">
      {LIMIT_FIELDS.map((f) => (
        <Field key={f.key} label={f.label} hint={`${f.hint} Range ${LIMIT_BOUNDS[f.key][0]}–${LIMIT_BOUNDS[f.key][1]}.`}>
          <NumberInput value={limits[f.key]} bounds={LIMIT_BOUNDS[f.key]} onCommit={(v) => void update({ limits: { [f.key]: v } })} />
        </Field>
      ))}
    </div>
  )
}

function NumberInput({ value, bounds, onCommit }: { value: number; bounds: [number, number]; onCommit(v: number): void }): React.JSX.Element {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = (): void => {
    const n = Number(draft)
    if (Number.isFinite(n)) onCommit(Math.min(bounds[1], Math.max(bounds[0], Math.round(n))))
    else setDraft(String(value))
  }
  return (
    <input
      type="number"
      className={inputCls}
      value={draft}
      min={bounds[0]}
      max={bounds[1]}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  )
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange(v: boolean): void; label: string; hint?: string }): React.JSX.Element {
  return (
    <label className="mb-3 flex items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 accent-accent" />
      <span>
        <span className="block text-[12.5px]">{label}</span>
        {hint && <span className="block text-[11px] text-fg-subtle">{hint}</span>}
      </span>
    </label>
  )
}

function EditorSection(): React.JSX.Element {
  const editor = useSettingsStore((s) => s.settings.editor)
  const update = useSettingsStore((s) => s.update)
  return (
    <div className="max-w-md">
      <Field label={`Font size: ${editor.fontSize}px`} hint="Shortcut: Ctrl+= / Ctrl+-">
        <input type="range" min={9} max={32} value={editor.fontSize} onChange={(e) => void update({ editor: { fontSize: Number(e.target.value) } })} className="w-full accent-accent" />
      </Field>
      <Toggle checked={editor.wordWrap} onChange={(v) => void update({ editor: { wordWrap: v } })} label="Word wrap" />
      <Toggle checked={editor.minimap} onChange={(v) => void update({ editor: { minimap: v } })} label="Show minimap" />
      <Toggle
        checked={editor.liveSyntaxCheck}
        onChange={(v) => void update({ editor: { liveSyntaxCheck: v } })}
        label="Live syntax checking"
        hint="Checks syntax as you type with the local interpreter (compile only, nothing runs)."
      />
    </div>
  )
}

function AiSection(): React.JSX.Element {
  const ai = useSettingsStore((s) => s.settings.ai)
  const update = useSettingsStore((s) => s.update)
  const status = useTutorStore((s) => s.status)
  const refreshStatus = useTutorStore((s) => s.refreshStatus)
  const [models, setModels] = useState<AiModelList | null>(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [key, setKey] = useState('')
  const [keyMsg, setKeyMsg] = useState<string | null>(null)

  const loadModels = async (): Promise<void> => {
    setLoadingModels(true)
    try {
      setModels(await window.pyvisual.ai.models())
    } finally {
      setLoadingModels(false)
    }
    void refreshStatus()
  }

  useEffect(() => {
    void loadModels()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai.provider, ai.ollama.baseUrl, ai.cloud.baseUrl])

  const saveKey = async (): Promise<void> => {
    const res = await window.pyvisual.ai.setKey(key)
    setKeyMsg(res.ok ? 'API key saved securely.' : (res.error ?? 'Failed to save the key.'))
    if (res.ok) setKey('')
    void refreshStatus()
  }

  return (
    <div className="max-w-xl" data-testid="ai-settings">
      <div className="mb-5 grid grid-cols-2 gap-2">
        {(
          [
            ['ollama', 'Local · Ollama', 'Runs on this computer. Works offline. Your code never leaves the machine.'],
            ['openai-compatible', 'Cloud · OpenAI-compatible API', 'Uses a hosted model. Your code is sent only when you ask the tutor.']
          ] as const
        ).map(([id, title, desc]) => (
          <button
            key={id}
            type="button"
            onClick={() => void update({ ai: { provider: id } })}
            className={cx('rounded-md border p-3 text-left', ai.provider === id ? 'border-ai/60 bg-ai/5' : 'border-line hover:border-line-strong')}
          >
            <p className="flex items-center gap-1.5 text-[12.5px] font-medium">
              {ai.provider === id && <Check size={13} className="text-ai" />}
              {title}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-fg-muted">{desc}</p>
          </button>
        ))}
      </div>

      {status && (
        <p className={cx('mb-4 flex items-center gap-1.5 text-[12px]', status.ready ? 'text-accent' : 'text-warn')}>
          {status.ready ? <Check size={13} /> : <CircleAlert size={13} />} {status.detail}
        </p>
      )}

      {ai.provider === 'ollama' ? (
        <>
          <Field label="Ollama URL" hint="Default: http://127.0.0.1:11434">
            <TextInput value={ai.ollama.baseUrl} onCommit={(v) => void update({ ai: { ollama: { baseUrl: v } } })} />
          </Field>
          <ModelPicker
            value={ai.ollama.model}
            models={models}
            loading={loadingModels}
            onReload={loadModels}
            onChange={(v) => void update({ ai: { ollama: { model: v } } })}
            emptyHint="Install a model with: ollama pull llama3.2 (or qwen2.5-coder, mistral, …)"
          />
        </>
      ) : (
        <>
          <Field label="Provider name" hint="A label shown in the tutor panel.">
            <TextInput value={ai.cloud.label} onCommit={(v) => void update({ ai: { cloud: { label: v } } })} />
          </Field>
          <Field label="API endpoint (base URL)" hint="Any OpenAI-compatible API, e.g. https://api.openai.com/v1. Must be https:// unless it is localhost.">
            <TextInput value={ai.cloud.baseUrl} onCommit={(v) => void update({ ai: { cloud: { baseUrl: v } } })} />
          </Field>
          <ModelPicker value={ai.cloud.model} models={models} loading={loadingModels} onReload={loadModels} onChange={(v) => void update({ ai: { cloud: { model: v } } })} allowCustom />
          <Field
            label="API key"
            hint={
              <>
                Stored encrypted with Windows DPAPI (Electron safeStorage). It is never shown again or exposed to the interface.{' '}
                {status?.hasApiKey ? <span className="text-accent">A key is saved.</span> : <span className="text-warn">No key saved.</span>}
              </>
            }
          >
            <div className="flex gap-2">
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-…" className={inputCls} autoComplete="off" spellCheck={false} />
              <button type="button" disabled={!key.trim()} onClick={() => void saveKey()} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-ai px-3 text-[12px] font-semibold text-zinc-950 disabled:opacity-40">
                <KeyRound size={13} /> Save
              </button>
              <button
                type="button"
                disabled={!status?.hasApiKey}
                onClick={async () => {
                  await window.pyvisual.ai.clearKey()
                  setKeyMsg('API key removed.')
                  void refreshStatus()
                }}
                className="h-8 shrink-0 rounded-md border border-line px-3 text-[12px] disabled:opacity-40"
              >
                Remove
              </button>
            </div>
          </Field>
          {keyMsg && <p className="-mt-2 mb-3 text-[12px] text-fg-muted">{keyMsg}</p>}
        </>
      )}
      <Field label={`Temperature: ${ai.temperature.toFixed(1)}`} hint="Lower values give more focused, consistent explanations.">
        <input type="range" min={0} max={1} step={0.1} value={ai.temperature} onChange={(e) => void update({ ai: { temperature: Number(e.target.value) } })} className="w-full accent-ai" />
      </Field>
    </div>
  )
}

function TextInput({ value, onCommit }: { value: string; onCommit(v: string): void }): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <input
      className={inputCls}
      value={draft}
      spellCheck={false}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== value && onCommit(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && onCommit(draft.trim())}
    />
  )
}

function ModelPicker({
  value,
  models,
  loading,
  onReload,
  onChange,
  emptyHint,
  allowCustom
}: {
  value: string
  models: AiModelList | null
  loading: boolean
  onReload(): void
  onChange(v: string): void
  emptyHint?: string
  allowCustom?: boolean
}): React.JSX.Element {
  const list = models?.models ?? []
  return (
    <Field
      label="Model"
      hint={models && !models.ok ? <span className="text-warn">{models.error}</span> : list.length === 0 && !loading ? emptyHint : undefined}
    >
      <div className="flex gap-2">
        {allowCustom || list.length === 0 ? (
          <>
            <TextInput value={value} onCommit={onChange} />
            {list.length > 0 && (
              <select className={cx(inputCls, 'w-48')} value="" onChange={(e) => e.target.value && onChange(e.target.value)} aria-label="Pick a model">
                <option value="">Pick from list…</option>
                {list.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
          </>
        ) : (
          <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} data-testid="model-select">
            <option value="">Select a model…</option>
            {list.map((m) => (
              <option key={m}>{m}</option>
            ))}
            {value && !list.includes(value) && <option value={value}>{value} (not installed)</option>}
          </select>
        )}
        <button type="button" onClick={onReload} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-line px-2 text-[12px] text-fg-muted hover:text-fg" aria-label="Reload models">
          {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        </button>
      </div>
    </Field>
  )
}

function PrivacySection(): React.JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null)
  useEffect(() => {
    void window.pyvisual.app.info().then(setInfo)
  }, [])
  return (
    <div className="max-w-2xl space-y-4 text-[12.5px] leading-relaxed text-fg-muted">
      <section>
        <h3 className="mb-1 font-semibold text-fg">Your code stays in memory</h3>
        <p>
          PyVisual never saves your code: no auto-save, no project files, no history, no browser storage. The code, output, execution trace and tutor conversation are
          kept in memory and discarded when you close the app. Each program runs in a temporary folder that is deleted when it finishes.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-semibold text-fg">AI requests are always explicit</h3>
        <p>
          Nothing is sent to an AI provider unless you press a tutor button or send a message. With Ollama, everything stays on this computer. With a cloud provider,
          PyVisual asks for confirmation once per session before sending code, and the panel shows a "Cloud" badge.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-semibold text-fg">Execution sandbox: limitations</h3>
        <p>
          Programs run in a separate Python process with a time limit, OS memory and CPU limits, no child processes, and an audit hook that blocks network access,
          process creation, native libraries and file access outside the session folder. This protects against common mistakes. It is <b className="text-fg">not</b> a
          security boundary against deliberately malicious code. Only run code you trust. See SECURITY.md for details.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-semibold text-fg">What is stored</h3>
        <p>
          Only settings (runtime choice, limits, editor and AI options) in the app's settings file, and an API key encrypted with the OS credential protection
          {info ? (info.credentialEncryption ? ' (available on this system)' : ' (not available on this system; keys cannot be saved)') : ''}. Diagnostic logs never
          contain code, program output or keys.
        </p>
      </section>
      {info && (
        <p className="text-[11px] text-fg-subtle">
          PyVisual {info.version} · Electron {info.electron} · {info.platform} · {info.isPackaged ? 'installed build' : 'development build'}
        </p>
      )}
    </div>
  )
}
