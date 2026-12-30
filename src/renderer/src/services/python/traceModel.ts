/**
 * In-memory model of a captured execution trace.
 *
 * Heap objects arrive as per-step deltas (only created/mutated objects). The
 * HeapStore keeps a version list per object id so any step can be
 * reconstructed with a binary search, without copying object graphs per step.
 */
import type { EncodedValue, HeapObject, MetaMessage, StepMessage } from '@shared/protocol'

interface Version {
  step: number
  obj: HeapObject
}

export class HeapStore {
  private versions = new Map<string, Version[]>()

  apply(step: number, changes: Record<string, HeapObject>): void {
    for (const id in changes) {
      let list = this.versions.get(id)
      if (!list) this.versions.set(id, (list = []))
      list.push({ step, obj: changes[id] })
    }
  }

  private index(id: string, step: number): number {
    const list = this.versions.get(id)
    if (!list) return -1
    let lo = 0
    let hi = list.length - 1
    let found = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (list[mid].step <= step) {
        found = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    return found
  }

  get(id: string, step: number): HeapObject | undefined {
    const i = this.index(id, step)
    return i >= 0 ? this.versions.get(id)![i].obj : undefined
  }

  /** True when the object got a new version exactly at `step`. */
  changedAt(id: string, step: number): boolean {
    const i = this.index(id, step)
    return i >= 0 && this.versions.get(id)![i].step === step
  }

  /** Step at which this object first appeared. */
  firstSeen(id: string): number | undefined {
    return this.versions.get(id)?.[0]?.step
  }

  get objectCount(): number {
    return this.versions.size
  }
}

export type Resolver = (id: string) => HeapObject | undefined

export class Trace {
  readonly steps: StepMessage[] = []
  readonly heap = new HeapStore()
  meta: MetaMessage | null = null
  truncated = false
  private loopTotals = new Map<number, number>()

  addStep(step: StepMessage): void {
    const index = this.steps.length
    this.heap.apply(index, step.heap)
    // Deltas now live in the HeapStore; drop them from the step to save memory.
    this.steps.push({ ...step, heap: {} })
    this.loopTotals.clear()
  }

  get length(): number {
    return this.steps.length
  }

  resolver(step: number): Resolver {
    return (id) => this.heap.get(id, step)
  }

  /** Heap objects reachable at `step`, in discovery order. */
  heapAt(step: number): [string, HeapObject][] {
    const s = this.steps[step]
    if (!s) return []
    const out: [string, HeapObject][] = []
    for (const id of s.objs) {
      const obj = this.heap.get(id, step)
      if (obj) out.push([id, obj])
    }
    return out
  }

  /** Whether the object graph reachable from `value` changed at `step`. */
  mutatedAt(value: EncodedValue, step: number, depth = 4, seen = new Set<string>()): boolean {
    if (value.t !== 'ref' || depth < 0 || seen.has(value.id)) return false
    seen.add(value.id)
    if (this.heap.changedAt(value.id, step) && this.heap.firstSeen(value.id) !== step) return true
    const obj = this.heap.get(value.id, step)
    if (!obj) return false
    for (const child of childValues(obj)) if (this.mutatedAt(child, step, depth - 1, seen)) return true
    return false
  }

  /** Final iteration count of a loop activation, if the trace shows it ending. */
  loopTotal(act: number, from: number): number | undefined {
    if (this.loopTotals.has(act)) return this.loopTotals.get(act)
    let last: number | undefined
    let ended = false
    const depth = this.steps[from]?.depth
    for (let j = from; j < this.steps.length; j++) {
      const step = this.steps[j]
      const snap = step.loops.find((l) => l.act === act)
      if (snap && step.ev === 'return' && step.depth === depth) {
        // the frame that owns the loop is returning: the loop is over
        last = snap.iter
        ended = true
        break
      }
      if (snap) last = snap.iter
      else if (last !== undefined) {
        // the activation disappeared: either it finished or a call is running inside it
        const stillOnStack = this.steps[j].depth > this.steps[from].depth
        if (!stillOnStack) {
          ended = true
          break
        }
      }
    }
    const total = ended ? last : undefined
    if (total !== undefined) this.loopTotals.set(act, total)
    return total
  }
}

export function childValues(obj: HeapObject): EncodedValue[] {
  switch (obj.k) {
    case 'list':
    case 'tuple':
    case 'set':
      return [...obj.items, ...(obj.attrs ?? []).map((a) => a[1])]
    case 'dict':
      return [...obj.entries.flat(), ...(obj.attrs ?? []).map((a) => a[1])]
    case 'instance':
    case 'class':
      return obj.attrs.map((a) => a[1])
    case 'function':
      return obj.bound ? [obj.bound] : []
    default:
      return []
  }
}
