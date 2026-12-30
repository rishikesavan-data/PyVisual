/**
 * Frames-and-objects diagram reflecting Python's reference model: names live in
 * frames and *refer* to objects on the heap. Two names bound to the same object
 * draw two arrows to one box. Immutable scalars are drawn inline for readability.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { EncodedValue, FrameSnapshot, HeapObject } from '@shared/protocol'
import type { Trace } from '../../../services/python/traceModel'
import { formatScalar, shortId } from '../../../services/python/format'
import { cx } from '../../common/ui'

interface Props {
  trace: Trace
  index: number
}

interface Arrow {
  key: string
  d: string
  src: string
  highlighted: boolean
}

export function MemoryVisualizer({ trace, index }: Props): React.JSX.Element {
  const step = trace.steps[index]
  const container = useRef<HTMLDivElement>(null)
  const [arrows, setArrows] = useState<Arrow[]>([])
  const [hover, setHover] = useState<string | null>(null)
  const [showFunctions, setShowFunctions] = useState(true)
  const [size, setSize] = useState({ w: 0, h: 0 })

  const heap = useMemo(() => trace.heapAt(index), [trace, index])
  const visible = useMemo(() => {
    const hiddenKinds = showFunctions ? new Set<string>() : new Set(['function', 'class', 'module'])
    return heap.filter(([, o]) => !hiddenKinds.has(o.k))
  }, [heap, showFunctions])
  const visibleIds = useMemo(() => new Set(visible.map(([id]) => id)), [visible])
  const frames = step ? step.stack : []
  const topFid = frames[frames.length - 1]?.fid

  const measure = useCallback(() => {
    const root = container.current
    if (!root) return
    const base = root.getBoundingClientRect()
    const targets = new Map<string, DOMRect>()
    root.querySelectorAll<HTMLElement>('[data-obj-id]').forEach((el) => targets.set(el.dataset.objId!, el.getBoundingClientRect()))
    const next: Arrow[] = []
    root.querySelectorAll<HTMLElement>('[data-ref-src]').forEach((el) => {
      const target = targets.get(el.dataset.refTarget!)
      if (!target) return
      const r = el.getBoundingClientRect()
      const x1 = r.left + r.width / 2 - base.left + root.scrollLeft
      const y1 = r.top + r.height / 2 - base.top + root.scrollTop
      let x2 = target.left - base.left + root.scrollLeft
      const y2 = target.top + Math.min(14, target.height / 2) - base.top + root.scrollTop
      const fromObject = el.dataset.refSrc!.startsWith('obj:')
      if (fromObject && x2 < x1) x2 = target.left - base.left + root.scrollLeft + 10 // back-reference
      const dx = Math.max(40, Math.abs(x2 - x1) / 2)
      const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2 - 1} ${y2}`
      next.push({ key: el.dataset.refSrc!, d, src: el.dataset.refSrc!, highlighted: false })
    })
    setArrows(next)
    setSize({ w: root.scrollWidth, h: root.scrollHeight })
  }, [])

  useLayoutEffect(() => {
    measure()
  }, [measure, index, visible, trace])

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const ro = new ResizeObserver(() => measure())
    ro.observe(root)
    if (root.firstElementChild) ro.observe(root.firstElementChild)
    return () => ro.disconnect()
  }, [measure])

  if (!step) return <div />

  const resolvePrev = (id: string): HeapObject | undefined => (index > 0 ? trace.heap.get(id, index - 1) : undefined)

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-3 py-1.5 text-[11px] text-fg-muted">
        <span>Frames hold names · names refer to objects</span>
        <label className="ml-auto flex items-center gap-1.5">
          <input type="checkbox" checked={showFunctions} onChange={(e) => setShowFunctions(e.target.checked)} className="accent-accent" />
          Show functions & classes
        </label>
      </div>
      <div ref={container} className="relative min-h-0 flex-1 overflow-auto" onScroll={measure} data-testid="memory-visualizer">
        <div className="relative flex min-w-max items-start gap-20 p-4">
          <div className="flex w-64 shrink-0 flex-col gap-3">
            <ColumnTitle>Frames</ColumnTitle>
            {frames.map((f) => (
              <FrameBox
                key={f.fid}
                frame={f}
                active={f.fid === topFid}
                trace={trace}
                index={index}
                visibleIds={visibleIds}
                hover={hover}
                setHover={setHover}
                returnValue={f.fid === topFid && step.ev === 'return' ? step.ret : undefined}
              />
            ))}
          </div>
          <div className="flex min-w-72 flex-col gap-3">
            <ColumnTitle>Objects</ColumnTitle>
            {visible.length === 0 && <p className="text-[12px] text-fg-subtle">No objects yet.</p>}
            {visible.map(([id, obj]) => (
              <ObjectBox
                key={id}
                id={id}
                obj={obj}
                prev={resolvePrev(id)}
                changed={trace.heap.changedAt(id, index)}
                isNew={trace.heap.firstSeen(id) === index}
                visibleIds={visibleIds}
                resolve={(x) => trace.heap.get(x, index)}
                highlighted={hover !== null && arrows.some((a) => a.src === hover) && hoverTarget(container.current, hover) === id}
              />
            ))}
          </div>
        </div>
        <svg className="pointer-events-none absolute top-0 left-0" width={size.w} height={size.h} aria-hidden>
          <defs>
            <marker id="pv-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#71717a" />
            </marker>
            <marker id="pv-arrow-hl" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#86efac" />
            </marker>
          </defs>
          {arrows.map((a) => {
            const hl = hover === a.src
            return (
              <path
                key={a.key}
                d={a.d}
                fill="none"
                stroke={hl ? '#86efac' : '#52525b'}
                strokeWidth={hl ? 2 : 1.25}
                markerEnd={hl ? 'url(#pv-arrow-hl)' : 'url(#pv-arrow)'}
              />
            )
          })}
        </svg>
      </div>
    </div>
  )
}

function hoverTarget(root: HTMLElement | null, src: string): string | undefined {
  return root?.querySelector<HTMLElement>(`[data-ref-src="${CSS.escape(src)}"]`)?.dataset.refTarget
}

function ColumnTitle({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <h3 className="text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">{children}</h3>
}

function FrameBox({
  frame,
  active,
  trace,
  index,
  visibleIds,
  hover,
  setHover,
  returnValue
}: {
  frame: FrameSnapshot
  active: boolean
  trace: Trace
  index: number
  visibleIds: Set<string>
  hover: string | null
  setHover(k: string | null): void
  returnValue?: EncodedValue
}): React.JSX.Element {
  const prev = index > 0 ? trace.steps[index - 1].stack.find((f) => f.fid === frame.fid) : undefined
  const prevMap = new Map(prev?.locals ?? [])
  return (
    <div
      className={cx('rounded-md border bg-panel-2', active ? 'border-accent/50' : 'border-line')}
      data-testid={`frame-${frame.module ? 'global' : frame.fn}`}
    >
      <div className={cx('flex items-center justify-between border-b px-2.5 py-1 text-[11px]', active ? 'border-accent/30' : 'border-line')}>
        <span className={cx('font-mono font-semibold', active ? 'text-accent' : 'text-fg')}>{frame.module ? 'Global frame' : `${frame.fn}()`}</span>
        <span className="text-fg-subtle">line {frame.line}</span>
      </div>
      <table className="w-full text-[12px]">
        <tbody>
          {frame.locals.length === 0 && (
            <tr>
              <td className="px-2.5 py-1.5 text-fg-subtle italic">no variables</td>
            </tr>
          )}
          {frame.locals.map(([name, value]) => {
            const before = prevMap.get(name)
            const changed =
              !!prev && (before === undefined || JSON.stringify(before) !== JSON.stringify(value))
            const srcKey = `${frame.fid}:${name}`
            return (
              <tr
                key={name}
                className={cx('border-b border-line/50 last:border-0', changed && 'pv-flash')}
                onMouseEnter={() => setHover(srcKey)}
                onMouseLeave={() => setHover(null)}
              >
                <td className="w-1/2 px-2.5 py-1 text-right font-mono text-fg-muted">{name}</td>
                <td className={cx('px-2.5 py-1 font-mono', hover === srcKey && 'bg-accent/5')}>
                  <InlineValue value={value} srcKey={srcKey} visibleIds={visibleIds} />
                </td>
              </tr>
            )
          })}
          {returnValue && (
            <tr className="border-t border-line bg-ai/5">
              <td className="px-2.5 py-1 text-right font-mono text-ai">return</td>
              <td className="px-2.5 py-1 font-mono">
                <InlineValue value={returnValue} srcKey={`${frame.fid}:<return>`} visibleIds={visibleIds} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function InlineValue({ value, srcKey, visibleIds }: { value: EncodedValue; srcKey: string; visibleIds: Set<string> }): React.JSX.Element {
  if (value.t === 'ref') {
    if (!visibleIds.has(value.id)) return <span className="text-fg-subtle">→ (hidden)</span>
    return (
      <span
        className="inline-block h-2.5 w-2.5 rounded-full border-2 border-accent bg-panel"
        data-ref-src={srcKey}
        data-ref-target={value.id}
        title={`refers to object ${shortId(value.id)}`}
      />
    )
  }
  return <ScalarText value={value} />
}

export function ScalarText({ value }: { value: EncodedValue }): React.JSX.Element {
  const text = formatScalar(value) ?? '?'
  const color =
    value.t === 'str'
      ? 'text-accent'
      : value.t === 'int' || value.t === 'float' || value.t === 'complex'
        ? 'text-warn'
        : value.t === 'bool' || value.t === 'none'
          ? 'text-ai'
          : 'text-fg'
  return <span className={cx('break-all', color)}>{text}</span>
}

function ObjectBox({
  id,
  obj,
  prev,
  changed,
  isNew,
  visibleIds,
  resolve,
  highlighted
}: {
  id: string
  obj: HeapObject
  prev?: HeapObject
  changed: boolean
  isNew: boolean
  visibleIds: Set<string>
  resolve(id: string): HeapObject | undefined
  highlighted: boolean
}): React.JSX.Element {
  const label = obj.k === 'instance' ? `${obj.type} instance` : obj.k === 'class' ? `class ${obj.name}` : obj.type
  const mutated = changed && !isNew
  const cellKey = (i: number): string => `obj:${id}:${i}`
  const prevItem = (i: number): string | undefined =>
    prev && 'items' in prev ? JSON.stringify(prev.items[i]) : undefined

  let body: React.ReactNode
  switch (obj.k) {
    case 'list':
    case 'tuple':
    case 'set':
      body =
        obj.items.length === 0 ? (
          <span className="px-2 py-1.5 text-[12px] text-fg-subtle italic">empty</span>
        ) : (
          <div className="flex flex-wrap">
            {obj.items.map((v, i) => {
              const cellChanged = mutated && prevItem(i) !== JSON.stringify(v)
              return (
                <div key={i} className={cx('min-w-9 border-r border-line/60 px-2 py-1 last:border-r-0', cellChanged && 'pv-flash bg-accent/10')}>
                  {obj.k !== 'set' && <div className="text-[9px] text-fg-subtle">{i}</div>}
                  <div className="font-mono text-[12px]">
                    <InlineValue value={v} srcKey={cellKey(i)} visibleIds={visibleIds} />
                  </div>
                </div>
              )
            })}
            {obj.cut && <div className="px-2 py-1 text-[11px] text-fg-subtle">… {obj.len - obj.items.length} more</div>}
          </div>
        )
      break
    case 'dict': {
      const prevEntries = prev && prev.k === 'dict' ? new Map(prev.entries.map(([k, v]) => [JSON.stringify(k), JSON.stringify(v)])) : null
      body =
        obj.entries.length === 0 ? (
          <span className="px-2 py-1.5 text-[12px] text-fg-subtle italic">empty</span>
        ) : (
          <table className="w-full text-[12px]">
            <tbody>
              {obj.entries.map(([k, v], i) => {
                const old = prevEntries?.get(JSON.stringify(k))
                const cellChanged = mutated && old !== JSON.stringify(v)
                return (
                  <tr key={i} className={cx('border-b border-line/50 last:border-0', cellChanged && 'pv-flash bg-accent/10')}>
                    <td className="border-r border-line/60 px-2 py-1 font-mono">
                      <InlineValue value={k} srcKey={`${cellKey(i)}:k`} visibleIds={visibleIds} />
                    </td>
                    <td className="px-2 py-1 font-mono">
                      <InlineValue value={v} srcKey={`${cellKey(i)}:v`} visibleIds={visibleIds} />
                    </td>
                  </tr>
                )
              })}
              {obj.cut && (
                <tr>
                  <td colSpan={2} className="px-2 py-1 text-[11px] text-fg-subtle">
                    … {obj.len - obj.entries.length} more
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )
      break
    }
    case 'instance':
    case 'class':
      body = (
        <table className="w-full text-[12px]">
          <tbody>
            {obj.attrs.length === 0 && (
              <tr>
                <td className="px-2 py-1.5 text-fg-subtle italic">no attributes</td>
              </tr>
            )}
            {obj.attrs.map(([name, v], i) => {
              const target = v.t === 'ref' ? resolve(v.id) : undefined
              return (
                <tr key={name} className="border-b border-line/50 last:border-0">
                  <td className="border-r border-line/60 px-2 py-1 font-mono text-fg-muted">{name}</td>
                  <td className="px-2 py-1 font-mono">
                    {obj.k === 'class' && target?.k === 'function' ? (
                      <span className="text-info">{`def ${name}(${target.params.join(', ')})`}</span>
                    ) : (
                      <InlineValue value={v} srcKey={cellKey(i)} visibleIds={visibleIds} />
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )
      break
    case 'function':
      body = (
        <div className="px-2 py-1.5 font-mono text-[12px] text-info">
          {obj.builtin ? `built-in ${obj.name}` : `${obj.name}(${obj.params.join(', ')})`}
          {obj.line ? <span className="ml-2 text-fg-subtle">line {obj.line}</span> : null}
        </div>
      )
      break
    case 'module':
      body = <div className="px-2 py-1.5 font-mono text-[12px]">module {obj.name}</div>
      break
    case 'other':
      body = <div className="px-2 py-1.5 font-mono text-[12px] break-all">{obj.repr}</div>
      break
    case 'elided':
      body = (
        <div className="px-2 py-1.5 text-[12px] text-fg-subtle italic">
          not shown ({obj.why === 'depth' ? 'nesting depth limit' : 'object count limit'})
        </div>
      )
      break
  }

  return (
    <div
      data-obj-id={id}
      data-testid="heap-object"
      className={cx(
        'w-fit max-w-[28rem] rounded-md border bg-panel-2 transition-colors',
        highlighted ? 'border-accent' : mutated ? 'border-accent/60' : isNew ? 'border-info/50' : 'border-line'
      )}
    >
      <div className="flex items-center gap-2 border-b border-line/70 px-2 py-0.5 text-[10px]">
        <span className="font-semibold text-fg-muted">{label}</span>
        {'len' in obj && <span className="text-fg-subtle">len {obj.len}</span>}
        <span className="ml-auto font-mono text-fg-subtle" title={`id ${id}`}>
          id {shortId(id)}
        </span>
        {mutated && <span className="text-accent">mutated</span>}
        {isNew && <span className="text-info">new</span>}
      </div>
      {body}
    </div>
  )
}
