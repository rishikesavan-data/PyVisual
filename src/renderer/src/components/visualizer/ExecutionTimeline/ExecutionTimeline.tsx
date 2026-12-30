/** Virtualized list of every captured step. */
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CornerDownRight, CornerUpLeft, Zap } from 'lucide-react'
import type { Trace } from '../../../services/python/traceModel'
import { changeSummary } from '../../../services/python/variables'
import { formatValue } from '../../../services/python/format'
import { useEditorStore } from '../../../store/editorStore'
import { cx } from '../../common/ui'

const ROW = 26

export function ExecutionTimeline({ trace, index, length, goTo }: { trace: Trace; index: number; length: number; goTo(i: number): void }): React.JSX.Element {
  const scroller = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ top: 0, height: 400 })
  const breakpoints = useEditorStore((s) => s.breakpoints)

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const update = (): void => setViewport({ top: el.scrollTop, height: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [])

  // keep the current step in view
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const y = index * ROW
    if (y < el.scrollTop || y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - el.clientHeight / 2)
  }, [index])

  const first = Math.max(0, Math.floor(viewport.top / ROW) - 10)
  const last = Math.min(length - 1, Math.ceil((viewport.top + viewport.height) / ROW) + 10)
  const rows: React.JSX.Element[] = []
  for (let i = first; i <= last; i++) {
    const s = trace.steps[i]
    if (!s) continue
    const indent = Math.max(0, s.depth - 1) * 12
    const Icon = s.ev === 'call' ? CornerDownRight : s.ev === 'return' ? CornerUpLeft : s.ev === 'exception' ? Zap : ArrowRight
    const color = s.ev === 'call' ? 'text-info' : s.ev === 'return' ? 'text-ai' : s.ev === 'exception' ? 'text-danger' : 'text-fg-subtle'
    let summary = ''
    if (s.ev === 'call') summary = `call ${s.fn}()`
    else if (s.ev === 'return') summary = `${s.fn}() returns ${s.ret ? formatValue(s.ret, trace.resolver(i), 40) : 'None'}`
    else if (s.ev === 'exception') summary = `${s.exc?.type}: ${s.exc?.msg}`
    else summary = changeSummary(trace, i)
    rows.push(
      <button
        key={i}
        type="button"
        onClick={() => goTo(i)}
        className={cx(
          'absolute left-0 flex w-full items-center gap-2 px-3 text-left text-[12px] hover:bg-panel-3',
          i === index && 'bg-accent/10 text-fg'
        )}
        style={{ top: i * ROW, height: ROW }}
        aria-current={i === index}
      >
        <span className="w-12 shrink-0 text-right font-mono text-[11px] text-fg-subtle">{i + 1}</span>
        <span className="w-14 shrink-0 font-mono text-[11px] text-fg-muted">
          {breakpoints.has(s.line) && s.ev === 'line' && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-danger-strong" />}
          L{s.line}
        </span>
        <span style={{ width: indent }} className="shrink-0" />
        <Icon size={12} className={cx('shrink-0', color)} />
        <span className="w-24 shrink-0 truncate font-mono text-[11px] text-fg-muted">{s.fn === '<module>' ? 'module' : s.fn}</span>
        <span className={cx('truncate font-mono', s.ev === 'exception' ? 'text-danger' : 'text-fg')}>{summary}</span>
      </button>
    )
  }

  return (
    <div ref={scroller} className="relative h-full overflow-auto" data-testid="execution-timeline">
      <div style={{ height: length * ROW }} className="relative">
        {rows}
      </div>
    </div>
  )
}
