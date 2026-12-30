import { useState } from 'react'
import {
  Play,
  Bug,
  Square,
  RotateCcw,
  StepBack,
  StepForward,
  ArrowDownToLine,
  ArrowUpFromLine,
  Redo2,
  FastForward,
  Rewind,
  Pause,
  CirclePlay,
  BookOpen,
  Eraser,
  Loader2,
  Keyboard
} from 'lucide-react'
import { useExecutionStore, isLive, formatMs } from '../../store/executionStore'
import { useEditorStore } from '../../store/editorStore'
import { useTutorStore } from '../../store/tutorStore'
import { EXAMPLES, DEFAULT_PROGRAM } from '../../utils/examples'
import { PLAYBACK_SPEEDS } from '../../hooks/usePlayback'
import { IconButton, cx } from '../common/ui'

export function ExecutionToolbar({ speed, onSpeed }: { speed: number; onSpeed(ms: number): void }): React.JSX.Element {
  const status = useExecutionStore((s) => s.status)
  const mode = useExecutionStore((s) => s.mode)
  const length = useExecutionStore((s) => s.trace.length)
  useExecutionStore((s) => s.traceVersion)
  const current = useExecutionStore((s) => s.current)
  const playing = useExecutionStore((s) => s.playing)
  const info = useExecutionStore((s) => s.info)
  const ex = useExecutionStore.getState()
  const live = isLive(status)
  const hasTrace = length > 0
  const atStart = current <= 0
  const atEnd = current >= length - 1
  const [examplesOpen, setExamplesOpen] = useState(false)

  const loadCode = (code: string): void => {
    useExecutionStore.getState().reset()
    useEditorStore.getState().replaceCode(code)
    setExamplesOpen(false)
  }

  const resetSession = (): void => {
    if (!window.confirm('Reset the session? This clears the editor, output, trace and tutor conversation.')) return
    useTutorStore.getState().clear()
    loadCode(DEFAULT_PROGRAM)
  }

  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-panel px-2" role="toolbar" aria-label="Execution controls">
      <button
        type="button"
        onClick={() => void ex.start('run')}
        disabled={live}
        title="Run (F5)"
        data-testid="run-button"
        className="inline-flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-semibold text-zinc-950 transition-colors hover:bg-accent-strong disabled:opacity-40"
      >
        <Play size={14} fill="currentColor" /> Run
      </button>
      <button
        type="button"
        onClick={() => void ex.start('trace')}
        disabled={live}
        title="Debug: run and record every step for the visualizer (F6)"
        data-testid="debug-button"
        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-accent/40 px-3 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/10 disabled:opacity-40"
      >
        <Bug size={14} /> Debug
      </button>
      <IconButton icon={Square} label="Stop" shortcut="Shift+F5" tone="danger" disabled={!live} onClick={() => void ex.stop()} data-testid="stop-button" />
      <IconButton icon={RotateCcw} label="Restart" shortcut="Ctrl+Shift+F5" disabled={!mode} onClick={() => void ex.restart()} />

      <div className="mx-1.5 h-5 w-px bg-line" />

      <div className="flex items-center" role="group" aria-label="Step controls">
        <IconButton icon={Rewind} label="Reverse continue (previous breakpoint)" shortcut="Shift+F8" disabled={!hasTrace || atStart} onClick={ex.continueBack} />
        <IconButton icon={StepBack} label="Step backward" shortcut="Alt+←" disabled={!hasTrace || atStart} onClick={ex.stepBackward} data-testid="step-back" />
        <IconButton icon={StepForward} label="Step forward" shortcut="Alt+→" disabled={!hasTrace || atEnd} onClick={ex.stepForward} data-testid="step-forward" />
        <IconButton icon={Redo2} label="Step over" shortcut="F10" disabled={!hasTrace || atEnd} onClick={ex.stepOver} />
        <IconButton icon={ArrowDownToLine} label="Step into" shortcut="F11" disabled={!hasTrace || atEnd} onClick={ex.stepInto} />
        <IconButton icon={ArrowUpFromLine} label="Step out" shortcut="Shift+F11" disabled={!hasTrace || atEnd} onClick={ex.stepOut} />
        <IconButton icon={FastForward} label="Continue (next breakpoint)" shortcut="F8" disabled={!hasTrace || atEnd} onClick={ex.continue} />
        <IconButton
          icon={playing ? Pause : CirclePlay}
          label={playing ? 'Pause playback' : 'Play through steps'}
          tone={playing ? 'accent' : 'default'}
          disabled={!hasTrace || (atEnd && !playing)}
          onClick={() => ex.setPlaying(!playing)}
          data-testid="play-button"
        />
        <select
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => onSpeed(Number(e.target.value))}
          className="ml-1 h-6 rounded border border-line bg-panel-2 px-1 text-[11px] text-fg-muted"
        >
          {PLAYBACK_SPEEDS.map((s) => (
            <option key={s.ms} value={s.ms}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mx-1.5 h-5 w-px bg-line" />
      <StatusText status={status} mode={mode} current={current} length={length} info={info} />

      <div className="relative ml-auto flex items-center gap-0.5">
        <IconButton icon={BookOpen} label="Examples" showLabel onClick={() => setExamplesOpen((o) => !o)} aria-expanded={examplesOpen} data-testid="examples-button" />
        {examplesOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setExamplesOpen(false)} />
            <div className="absolute top-8 right-24 z-50 w-56 overflow-hidden rounded-lg border border-line bg-panel-2 py-1 shadow-xl shadow-black/50">
              <p className="px-3 py-1 text-[11px] text-fg-subtle">Replaces the editor contents</p>
              {EXAMPLES.map((e) => (
                <button
                  key={e.title}
                  type="button"
                  onClick={() => loadCode(e.code)}
                  className="block w-full px-3 py-1.5 text-left text-[12px] text-fg hover:bg-panel-3"
                >
                  {e.title}
                </button>
              ))}
            </div>
          </>
        )}
        <IconButton icon={Eraser} label="Reset session" showLabel onClick={resetSession} />
        <span className="ml-2 hidden items-center gap-1 text-[11px] text-fg-subtle xl:flex" title="F5 Run · F6 Debug · F9 Breakpoint · F10 Step over · F11 Step into">
          <Keyboard size={12} /> F5 · F6 · F9 · F10 · F11
        </span>
      </div>
    </div>
  )
}

function StatusText({
  status,
  mode,
  current,
  length,
  info
}: {
  status: string
  mode: string | null
  current: number
  length: number
  info: ReturnType<typeof useExecutionStore.getState>['info']
}): React.JSX.Element {
  let text: React.ReactNode = 'Ready'
  let tone = 'text-fg-muted'
  if (status === 'starting') text = <><Loader2 size={12} className="animate-spin" /> Starting Python…</>
  else if (status === 'running') {
    text = <><Loader2 size={12} className="animate-spin" /> {mode === 'trace' ? `Recording… ${length} steps` : 'Running…'}</>
    tone = 'text-accent'
  } else if (status === 'waiting_input') {
    text = 'Waiting for input in the console'
    tone = 'text-warn'
  } else if (status === 'finished') {
    text = `Finished${info.durationMs !== undefined ? ` in ${formatMs(info.durationMs)}` : ''}`
    tone = 'text-accent'
  } else if (status === 'failed') {
    text = info.endReason === 'timeout' ? 'Timed out' : 'Finished with an error'
    tone = 'text-danger'
  } else if (status === 'stopped') text = 'Stopped'
  return (
    <div className="flex items-center gap-3 text-[12px]" data-testid="exec-status">
      <span className={cx('inline-flex items-center gap-1.5', tone)}>{text}</span>
      {length > 0 && (
        <span className="font-mono text-[11px] text-fg-muted" data-testid="step-counter">
          step {current + 1}/{length}
          {info.traceTruncated ? '+' : ''}
        </span>
      )}
    </div>
  )
}
