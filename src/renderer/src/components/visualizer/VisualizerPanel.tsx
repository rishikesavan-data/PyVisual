import { Eye, Network, Table2, Layers, ListOrdered, Bug, CircleAlert, Info, Loader2 } from 'lucide-react'
import { useExecutionStore } from '../../store/executionStore'
import { useEditorStore } from '../../store/editorStore'
import { useLayoutStore, type VisualizerTab } from '../../store/layoutStore'
import { PanelFrame, Tabs, EmptyState, Badge, Kbd } from '../common/ui'
import { MemoryVisualizer } from './MemoryVisualizer/MemoryVisualizer'
import { VariableInspector } from './VariableInspector/VariableInspector'
import { CallStack } from './CallStack/CallStack'
import { LoopVisualizer } from './LoopVisualizer/LoopVisualizer'
import { ExecutionTimeline } from './ExecutionTimeline/ExecutionTimeline'
import { ErrorView } from './ErrorView'

const TABS: { id: VisualizerTab; label: string; icon: typeof Eye }[] = [
  { id: 'memory', label: 'Memory', icon: Network },
  { id: 'variables', label: 'Variables', icon: Table2 },
  { id: 'stack', label: 'Call Stack', icon: Layers },
  { id: 'timeline', label: 'Timeline', icon: ListOrdered }
]

const EVENT_LABEL = { call: 'function call', line: 'about to run', return: 'return', exception: 'exception raised' } as const

export function VisualizerPanel(): React.JSX.Element {
  const tab = useLayoutStore((s) => s.visualizerTab)
  const setTab = useLayoutStore((s) => s.setVisualizerTab)
  const trace = useExecutionStore((s) => s.trace)
  const length = useExecutionStore((s) => s.trace.length)
  useExecutionStore((s) => s.traceVersion)
  const current = useExecutionStore((s) => s.current)
  const goTo = useExecutionStore((s) => s.goTo)
  const mode = useExecutionStore((s) => s.mode)
  const status = useExecutionStore((s) => s.status)
  const error = useExecutionStore((s) => s.error)
  const info = useExecutionStore((s) => s.info)
  const tracedCode = useExecutionStore((s) => s.tracedCode)
  const code = useEditorStore((s) => s.code)
  const step = trace.steps[current]
  const stale = tracedCode !== null && tracedCode !== code

  let body: React.ReactNode
  if (!length) {
    if (mode === 'trace' && (status === 'starting' || status === 'running')) {
      body = <EmptyState icon={Loader2} title="Recording execution…" />
    } else if (error && mode === 'trace') {
      body = <ErrorView error={error} />
    } else {
      body = (
        <EmptyState icon={Bug} title="Visualize your program">
          Press <b className="text-accent">Debug</b> (<Kbd>F6</Kbd>) to run the code and record every step. Then move through the steps with the
          toolbar, <Kbd>F10</Kbd>/<Kbd>F11</Kbd>, or the timeline. Click the editor gutter (or press <Kbd>F9</Kbd>) to set breakpoints.
          {mode === 'run' && <p className="mt-2 text-fg-subtle">Run mode only executes the program. It does not record steps.</p>}
        </EmptyState>
      )
    }
  } else {
    body = (
      <div className="flex h-full flex-col">
        <StepHeader />
        {stale && (
          <div className="flex items-center gap-2 border-b border-warn/30 bg-warn/5 px-3 py-1.5 text-[12px] text-warn">
            <CircleAlert size={13} /> The code changed after this trace was recorded. Press Debug again to refresh it.
          </div>
        )}
        {info.traceTruncated && (
          <div className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[12px] text-fg-muted">
            <Info size={13} /> Recording stopped after {info.stepLimit} steps (the step limit in Settings). The program kept running to the end.
          </div>
        )}
        <LoopVisualizer trace={trace} index={current} />
        {step?.ev === 'exception' && step.exc && (
          <div className="border-b border-danger/30 bg-danger/5 px-3 py-1.5 font-mono text-[12px] text-danger">
            {step.exc.type}: {step.exc.msg} (line {step.line})
          </div>
        )}
        {error && current === length - 1 && <ErrorView error={error} compact={tab !== 'memory'} />}
        <div className="min-h-0 flex-1">
          {tab === 'memory' && <MemoryVisualizer trace={trace} index={current} />}
          {tab === 'variables' && <VariableInspector trace={trace} index={current} />}
          {tab === 'stack' && <CallStack trace={trace} index={current} />}
          {tab === 'timeline' && <ExecutionTimeline trace={trace} index={current} length={length} goTo={goTo} />}
        </div>
      </div>
    )
  }

  return (
    <PanelFrame title="Visualizer" icon={Eye} testId="visualizer-panel" actions={<Tabs tabs={TABS} value={tab} onChange={setTab} size="sm" />}>
      {body}
    </PanelFrame>
  )
}

function StepHeader(): React.JSX.Element {
  const trace = useExecutionStore((s) => s.trace)
  const length = useExecutionStore((s) => s.trace.length)
  const current = useExecutionStore((s) => s.current)
  const goTo = useExecutionStore((s) => s.goTo)
  const step = trace.steps[current]
  if (!step) return <div />
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line px-3 py-2">
      <div className="flex min-w-0 items-center gap-2 text-[12px]">
        <Badge tone={step.ev === 'exception' ? 'danger' : step.ev === 'call' ? 'info' : step.ev === 'return' ? 'ai' : 'accent'}>
          {EVENT_LABEL[step.ev]}
        </Badge>
        <span className="font-mono text-fg" data-testid="current-line">
          line {step.line}
        </span>
        <span className="truncate font-mono text-fg-muted">{step.fn === '<module>' ? 'module' : `in ${step.fn}()`}</span>
      </div>
      <input
        type="range"
        min={0}
        max={Math.max(0, length - 1)}
        value={current}
        onChange={(e) => goTo(Number(e.target.value))}
        aria-label="Execution step"
        className="h-1 min-w-24 flex-1 accent-accent"
        data-testid="step-slider"
      />
      <span className="shrink-0 font-mono text-[11px] text-fg-muted">
        {current + 1} / {length}
      </span>
    </div>
  )
}
