import { useMemo, useState } from 'react'
import type { Trace } from '../../../services/python/traceModel'
import { variableRows, type VarStatus } from '../../../services/python/variables'
import { Badge, cx } from '../../common/ui'

const STATUS: Record<VarStatus, { label: string; tone: 'accent' | 'info' | 'warn' | 'danger' | 'default' }> = {
  new: { label: 'created', tone: 'info' },
  changed: { label: 'reassigned', tone: 'accent' },
  mutated: { label: 'mutated', tone: 'warn' },
  deleted: { label: 'deleted', tone: 'danger' },
  same: { label: '', tone: 'default' }
}

export function VariableInspector({ trace, index }: { trace: Trace; index: number }): React.JSX.Element {
  const [allFrames, setAllFrames] = useState(false)
  const [hideFunctions, setHideFunctions] = useState(true)
  const rows = useMemo(() => {
    const list = variableRows(trace, index, allFrames ? 'all' : 'top+global')
    return hideFunctions ? list.filter((r) => !['function', 'type', 'module', 'builtin_function_or_method'].includes(r.type)) : list
  }, [trace, index, allFrames, hideFunctions])

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-4 border-b border-line px-3 py-1.5 text-[11px] text-fg-muted">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={allFrames} onChange={(e) => setAllFrames(e.target.checked)} className="accent-accent" />
          All frames
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={hideFunctions} onChange={(e) => setHideFunctions(e.target.checked)} className="accent-accent" />
          Hide functions, classes & modules
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto" data-testid="variable-inspector">
        <table className="w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10 bg-panel-2 text-left text-[11px] text-fg-subtle">
            <tr>
              <th className="px-3 py-1.5 font-medium">Variable</th>
              <th className="px-3 py-1.5 font-medium">Value</th>
              <th className="px-3 py-1.5 font-medium">Type</th>
              <th className="px-3 py-1.5 font-medium">Scope</th>
              <th className="px-3 py-1.5 font-medium">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-center text-fg-subtle">
                  No variables at this step.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.key} className={cx('border-b border-line/60', r.status !== 'same' && 'pv-flash', r.status === 'deleted' && 'opacity-60')}>
                <td className="px-3 py-1.5 font-mono text-fg">{r.name}</td>
                <td className="max-w-[18rem] px-3 py-1.5 font-mono break-all text-fg" data-selectable>
                  {r.preview}
                </td>
                <td className="px-3 py-1.5 font-mono text-info">{r.type}</td>
                <td className="px-3 py-1.5 text-fg-muted">{r.scopeKind === 'global' ? 'global' : `local · ${r.scope}()`}</td>
                <td className="px-3 py-1.5">
                  {r.status !== 'same' && (
                    <div className="flex flex-col items-start gap-0.5">
                      <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                      {r.previous !== undefined && <span className="font-mono text-[11px] text-fg-subtle">was {r.previous}</span>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
