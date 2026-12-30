import { Repeat, CornerDownRight, SkipForward, LogOut } from 'lucide-react'
import type { Trace } from '../../../services/python/traceModel'
import { loopViews, lineKinds } from '../../../services/python/loops'
import { formatValue } from '../../../services/python/format'
import { cx } from '../../common/ui'

/** Strip showing the active loops at the current step, their iteration and the last header check. */
export function LoopVisualizer({ trace, index }: { trace: Trace; index: number }): React.JSX.Element | null {
  const step = trace.steps[index]
  const views = loopViews(trace, index)
  if (!step) return null
  const kinds = lineKinds(trace, step.line)
  const top = step.stack[step.stack.length - 1]
  const locals = new Map(top?.locals ?? [])
  const resolve = trace.resolver(index)
  if (!views.length && !kinds.includes('break') && !kinds.includes('continue')) return null

  return (
    <div className="flex flex-wrap gap-2 border-b border-line px-3 py-2" data-testid="loop-visualizer">
      {views.map((v) => {
        const targetNames = (v.info.target ?? '').split(',').map((s) => s.trim()).filter((s) => locals.has(s))
        const pct = v.total ? Math.min(100, (v.iteration / v.total) * 100) : undefined
        return (
          <div
            key={v.act}
            className="min-w-56 flex-1 rounded-md border border-line bg-panel-2 px-2.5 py-1.5"
            style={{ marginLeft: v.nested * 6 }}
          >
            <div className="flex items-center gap-2 text-[12px]">
              <Repeat size={12} className="text-accent" />
              <code className="truncate font-mono text-fg">
                {v.info.kind === 'for' ? `for ${v.info.target} in ${v.info.iter}` : `while ${v.info.cond}`}
              </code>
              <span className="ml-auto shrink-0 text-[11px] text-fg-subtle">line {v.info.line}</span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
              <span className="font-medium text-fg" data-testid="loop-iteration">
                {v.atHeader
                  ? `${v.iteration}${v.total !== undefined ? ` of ${v.total}` : ''} iteration${v.iteration === 1 ? '' : 's'} done · checking`
                  : `iteration ${v.iteration}${v.total !== undefined ? ` of ${v.total}` : ''}`}
              </span>
              {pct !== undefined && (
                <div className="h-1 flex-1 overflow-hidden rounded bg-panel-3">
                  <div className="h-full bg-accent/70 transition-all" style={{ width: `${pct}%` }} />
                </div>
              )}
              {targetNames.map((n) => (
                <code key={n} className="rounded bg-panel-3 px-1 font-mono text-warn">
                  {n} = {formatValue(locals.get(n)!, resolve, 24)}
                </code>
              ))}
            </div>
            {v.check && v.check !== 'pending' && (
              <div className={cx('mt-1 flex items-center gap-1 text-[11px]', v.check === 'enter' ? 'text-accent' : 'text-danger')}>
                <CornerDownRight size={11} />
                {v.info.kind === 'while'
                  ? `condition ${v.info.cond} → ${v.check === 'enter' ? 'True: run the body' : 'False: leave the loop'}`
                  : v.check === 'enter'
                    ? 'next item taken: run the body'
                    : 'no items left: leave the loop'}
                <span className="text-fg-subtle">(from the next recorded step)</span>
              </div>
            )}
          </div>
        )
      })}
      {kinds.includes('break') && (
        <div className="flex items-center gap-1.5 rounded-md border border-danger/30 bg-danger/5 px-2.5 py-1.5 text-[12px] text-danger">
          <LogOut size={12} /> <code>break</code> leaves the innermost loop
        </div>
      )}
      {kinds.includes('continue') && (
        <div className="flex items-center gap-1.5 rounded-md border border-warn/30 bg-warn/5 px-2.5 py-1.5 text-[12px] text-warn">
          <SkipForward size={12} /> <code>continue</code> jumps to the next iteration
        </div>
      )}
    </div>
  )
}
