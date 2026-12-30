import { useEffect, useMemo, useRef, useState } from 'react'
import { Terminal, TriangleAlert, Info, Trash2, CornerDownLeft, ShieldCheck, ShieldAlert } from 'lucide-react'
import { useExecutionStore, formatMs, type ConsoleChunk } from '../../store/executionStore'
import { useLayoutStore, type BottomTab } from '../../store/layoutStore'
import { useSettingsStore } from '../../store/settingsStore'
import { Tabs, IconButton, Badge, cx } from '../common/ui'
import { ErrorView } from '../visualizer/ErrorView'

export function BottomPanel(): React.JSX.Element {
  const tab = useLayoutStore((s) => s.bottomTab)
  const setTab = useLayoutStore((s) => s.setBottomTab)
  const error = useExecutionStore((s) => s.error)
  const startError = useExecutionStore((s) => s.startError)
  const errCount = (error ? 1 : 0) + (startError ? 1 : 0)

  useEffect(() => {
    if (error || startError) setTab('errors')
  }, [error, startError, setTab])

  return (
    <section className="flex h-full min-h-0 flex-col bg-panel" data-testid="bottom-panel">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-2">
        <Tabs<BottomTab>
          tabs={[
            { id: 'output', label: 'Output', icon: Terminal },
            {
              id: 'errors',
              label: 'Errors',
              icon: TriangleAlert,
              badge: errCount ? <span className="rounded bg-danger/20 px-1 text-[10px] text-danger">{errCount}</span> : undefined
            },
            { id: 'info', label: 'Execution Info', icon: Info }
          ]}
          value={tab}
          onChange={setTab}
          size="sm"
        />
      </header>
      <div className="min-h-0 flex-1">
        {tab === 'output' && <OutputConsole />}
        {tab === 'errors' && <ErrorsConsole />}
        {tab === 'info' && <InfoConsole />}
      </div>
    </section>
  )
}

function OutputConsole(): React.JSX.Element {
  const chunks = useExecutionStore((s) => s.console)
  const status = useExecutionStore((s) => s.status)
  const mode = useExecutionStore((s) => s.mode)
  const runId = useExecutionStore((s) => s.runId)
  const prompt = useExecutionStore((s) => s.inputPrompt)
  const sendInput = useExecutionStore((s) => s.sendInput)
  const trace = useExecutionStore((s) => s.trace)
  const length = useExecutionStore((s) => s.trace.length)
  const current = useExecutionStore((s) => s.current)
  const startError = useExecutionStore((s) => s.startError)
  const [syncToStep, setSyncToStep] = useState(true)
  const [input, setInput] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const waiting = status === 'waiting_input'

  const limit = mode === 'trace' && length > 0 && syncToStep && status !== 'running' && status !== 'waiting_input' ? trace.steps[current]?.out ?? null : null
  const { visible, hiddenChars } = useMemo(() => clipChunks(chunks, limit), [chunks, limit])

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [visible, waiting])

  useEffect(() => {
    if (waiting) inputRef.current?.focus()
  }, [waiting])

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line/60 px-3 py-1 text-[11px] text-fg-muted">
        {mode === 'trace' && length > 0 && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={syncToStep} onChange={(e) => setSyncToStep(e.target.checked)} className="accent-accent" />
            Show output up to the current step
          </label>
        )}
        {limit !== null && hiddenChars > 0 && <span className="text-fg-subtle">{hiddenChars} more character(s) are printed after this step</span>}
        <IconButton icon={Trash2} label="Clear output" size="sm" className="ml-auto" disabled={!chunks.length || !!runId && status === 'running'} onClick={() => useExecutionStore.setState({ console: [] })} />
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto px-3 py-2 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap" data-selectable data-testid="output-console">
        {startError && <span className="text-danger">{startError}</span>}
        {!visible.length && !startError && (
          <span className="text-fg-subtle">{hiddenChars > 0 ? 'No output yet at this step.' : 'Program output appears here. Press Run (F5).'}</span>
        )}
        {visible.map((c, i) => (
          <span key={i} className={cx(c.kind === 'err' && 'text-danger', c.kind === 'system' && 'text-fg-subtle', c.kind === 'input' && 'text-info')}>
            {c.text}
          </span>
        ))}
      </div>
      {waiting && (
        <form
          className="flex shrink-0 items-center gap-2 border-t border-warn/30 bg-warn/5 px-3 py-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            void sendInput(input)
            setInput('')
          }}
        >
          <span className="text-[11px] text-warn">input{prompt ? `: ${prompt}` : ''}</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-7 flex-1 rounded border border-line bg-panel-2 px-2 font-mono text-[12.5px] text-fg outline-none focus:border-warn/60"
            placeholder="Type a value and press Enter"
            aria-label="Program input"
            data-testid="stdin-input"
          />
          <button type="submit" className="inline-flex h-7 items-center gap-1 rounded bg-warn/20 px-2 text-[12px] text-warn hover:bg-warn/30">
            <CornerDownLeft size={12} /> Send
          </button>
        </form>
      )}
    </div>
  )
}

function clipChunks(chunks: ConsoleChunk[], limit: number | null): { visible: ConsoleChunk[]; hiddenChars: number } {
  if (limit === null) return { visible: chunks, hiddenChars: 0 }
  const visible: ConsoleChunk[] = []
  let hidden = 0
  for (const c of chunks) {
    if (c.kind === 'system' || c.kind === 'input') {
      if (hidden === 0) visible.push(c)
      continue
    }
    const end = c.offset + c.text.length
    if (end <= limit) visible.push(c)
    else if (c.offset < limit) {
      visible.push({ ...c, text: c.text.slice(0, limit - c.offset) })
      hidden += end - limit
    } else hidden += c.text.length
  }
  return { visible, hiddenChars: hidden }
}

function ErrorsConsole(): React.JSX.Element {
  const error = useExecutionStore((s) => s.error)
  const startError = useExecutionStore((s) => s.startError)
  const info = useExecutionStore((s) => s.info)
  const chunks = useExecutionStore((s) => s.console)
  const stderr = chunks.filter((c) => c.kind === 'err').map((c) => c.text).join('')
  const empty = !error && !startError && !stderr && !info.hostStderr && !info.malformed
  return (
    <div className="h-full overflow-auto" data-testid="errors-console">
      {empty && <p className="px-3 py-2 text-[12px] text-fg-subtle">No errors.</p>}
      {startError && <p className="m-3 rounded border border-danger/40 bg-danger/5 p-2 text-[12px] text-danger">{startError}</p>}
      {error && <ErrorView error={error} />}
      {stderr && (
        <div className="px-3 py-2">
          <p className="mb-1 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">Program stderr</p>
          <pre className="font-mono text-[12px] whitespace-pre-wrap text-danger" data-selectable>
            {stderr}
          </pre>
        </div>
      )}
      {info.hostStderr && (
        <div className="px-3 py-2">
          <p className="mb-1 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">Interpreter diagnostics</p>
          <pre className="font-mono text-[12px] whitespace-pre-wrap text-fg-muted" data-selectable>
            {info.hostStderr}
          </pre>
        </div>
      )}
      {info.malformed > 0 && (
        <p className="px-3 py-2 text-[12px] text-warn">{info.malformed} malformed runtime message(s) were ignored.</p>
      )}
    </div>
  )
}

function InfoConsole(): React.JSX.Element {
  const info = useExecutionStore((s) => s.info)
  const status = useExecutionStore((s) => s.status)
  const mode = useExecutionStore((s) => s.mode)
  const length = useExecutionStore((s) => s.trace.length)
  const objects = useExecutionStore((s) => s.trace.heap.objectCount)
  useExecutionStore((s) => s.traceVersion)
  const runtime = useSettingsStore((s) => s.runtime)
  const limits = useSettingsStore((s) => s.settings.limits)
  const sandboxOk = info.sandbox && info.sandbox.warnings.length === 0
  const rows: [string, React.ReactNode][] = [
    ['Status', status],
    ['Mode', mode === 'trace' ? 'Debug (traced)' : mode === 'run' ? 'Run' : '—'],
    ['Interpreter', runtime?.active ? `${runtime.active.kind === 'bundled' ? 'Bundled' : 'System'} Python ${runtime.active.version}` : '—'],
    ['Executable', info.executable ?? runtime?.active?.path ?? '—'],
    ['Execution time', info.durationMs !== undefined ? formatMs(info.durationMs) : '—'],
    ['Wall time (incl. startup)', info.wallMs !== undefined ? formatMs(info.wallMs) : '—'],
    ['Ended', info.endReason ?? '—'],
    ['Recorded steps', mode === 'trace' ? `${length}${info.traceTruncated ? ` (limit ${info.stepLimit} reached)` : ''}` : '—'],
    ['Distinct objects seen', mode === 'trace' ? objects : '—'],
    ['Output truncated', info.outputTruncated ? 'yes' : 'no'],
    ['Limits', `${limits.timeoutSeconds}s timeout · ${limits.cpuSeconds}s CPU · ${limits.memoryMb} MB · ${limits.maxSteps} steps`]
  ]
  return (
    <div className="h-full overflow-auto px-3 py-2" data-testid="info-console">
      <table className="text-[12px]">
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="py-0.5 pr-6 text-fg-subtle">{k}</td>
              <td className="py-0.5 font-mono text-fg" data-selectable>
                {v}
              </td>
            </tr>
          ))}
          <tr>
            <td className="py-0.5 pr-6 align-top text-fg-subtle">Sandbox</td>
            <td className="py-0.5">
              {info.sandbox ? (
                <div className="flex flex-wrap items-center gap-1">
                  {sandboxOk ? <ShieldCheck size={13} className="text-accent" /> : <ShieldAlert size={13} className="text-warn" />}
                  {info.sandbox.applied.map((a) => (
                    <Badge key={a}>{a}</Badge>
                  ))}
                  {info.sandbox.warnings.map((w) => (
                    <Badge key={w} tone="warn">
                      {w}
                    </Badge>
                  ))}
                </div>
              ) : (
                <span className="text-fg-subtle">—</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 max-w-2xl text-[11px] leading-relaxed text-fg-subtle">
        Programs run locally in a separate Python process with resource limits and a best-effort sandbox. This is not a security boundary for hostile code. See SECURITY.md.
      </p>
    </div>
  )
}
