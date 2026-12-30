import { useMemo } from 'react'
import { Layers, Repeat } from 'lucide-react'
import type { EncodedValue } from '@shared/protocol'
import type { Resolver, Trace } from '../../../services/python/traceModel'
import { buildCallTree, countCalls, hasRecursion, type CallNode } from '../../../services/python/callTree'
import { formatValue } from '../../../services/python/format'
import { useExecutionStore } from '../../../store/executionStore'
import { Badge, cx } from '../../common/ui'

export function CallStack({ trace, index }: { trace: Trace; index: number }): React.JSX.Element {
  const step = trace.steps[index]
  const tree = useMemo(() => buildCallTree(trace, index), [trace, index])
  const recursion = useMemo(() => hasRecursion(tree), [tree])
  const goTo = useExecutionStore((s) => s.goTo)
  const resolve = trace.resolver(index)
  const frames = step ? [...step.stack].reverse() : []

  return (
    <div className="flex h-full flex-col overflow-auto p-3" data-testid="call-stack">
      <section>
        <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">
          <Layers size={12} /> Call stack <span className="font-normal normal-case">(depth {frames.length})</span>
        </h3>
        <div className="flex flex-col gap-1">
          {frames.map((f, i) => (
            <div
              key={f.fid}
              className={cx(
                'flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[12px] transition-all',
                i === 0 ? 'border-accent/50 bg-accent/5' : 'border-line bg-panel-2'
              )}
              style={{ marginLeft: `${(frames.length - 1 - i) * 10}px` }}
            >
              <span className={i === 0 ? 'text-accent' : 'text-fg'}>
                {f.module ? '<module>' : `${f.fn}(${argsText(f.locals, resolve)})`}
              </span>
              <span className="ml-auto text-[11px] text-fg-subtle">line {f.line}</span>
              {i === 0 && step?.ev === 'return' && step.ret && (
                <Badge tone="ai">returns {formatValue(step.ret, resolve, 30)}</Badge>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mt-5">
        <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">
          <Repeat size={12} /> Call history
          <span className="font-normal normal-case">{countCalls(tree)} call(s) so far</span>
          {recursion && <Badge tone="ai">recursion</Badge>}
        </h3>
        {tree.length === 0 ? (
          <p className="text-[12px] text-fg-subtle">No function calls yet at this step.</p>
        ) : (
          <div className="flex flex-col gap-0.5">
            {tree.map((n) => (
              <CallTreeNode key={`${n.fid}-${n.callStep}`} node={n} trace={trace} index={index} goTo={goTo} level={0} />
            ))}
          </div>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-fg-subtle">
          Each row is one call. Indentation shows which call made it. Returned values appear as calls finish and the stack unwinds. Click a row to jump to that call.
        </p>
      </section>
    </div>
  )
}

function argsText(locals: [string, EncodedValue][], resolve: Resolver): string {
  return locals
    .slice(0, 4)
    .map(([k, v]) => `${k}=${formatValue(v, resolve, 24)}`)
    .join(', ') + (locals.length > 4 ? ', …' : '')
}

function CallTreeNode({
  node,
  trace,
  index,
  goTo,
  level
}: {
  node: CallNode
  trace: Trace
  index: number
  goTo(i: number): void
  level: number
}): React.JSX.Element {
  const resolveCall = trace.resolver(node.callStep)
  const args = node.args.map(([k, v]) => `${k}=${formatValue(v, resolveCall, 24)}`).join(', ')
  const isCurrent = trace.steps[index]?.stack[trace.steps[index].stack.length - 1]?.fid === node.fid
  return (
    <>
      <button
        type="button"
        onClick={() => goTo(node.callStep)}
        className={cx(
          'flex items-center gap-2 rounded px-2 py-1 text-left font-mono text-[12px] hover:bg-panel-3',
          isCurrent && 'bg-accent/10'
        )}
        style={{ paddingLeft: `${8 + level * 16}px` }}
      >
        <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', node.active ? 'bg-accent' : 'bg-fg-subtle')} />
        <span className={node.active ? 'text-fg' : 'text-fg-muted'}>
          {node.fn}({args})
        </span>
        {node.ret && node.returnStep !== undefined && (
          <span className="text-ai">→ {formatValue(node.ret, trace.resolver(node.returnStep), 30)}</span>
        )}
        {node.exception && !node.ret && <span className="text-danger">✕ {node.exception}</span>}
        {node.active && <span className="text-[11px] text-accent">running</span>}
      </button>
      {node.children.map((c) => (
        <CallTreeNode key={`${c.fid}-${c.callStep}`} node={c} trace={trace} index={index} goTo={goTo} level={level + 1} />
      ))}
    </>
  )
}
