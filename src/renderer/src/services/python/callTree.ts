/** Call tree reconstructed from call/return events up to a given step (for recursion views). */
import type { EncodedValue } from '@shared/protocol'
import type { Trace } from './traceModel'

export interface CallNode {
  fid: number
  fn: string
  args: [string, EncodedValue][]
  callStep: number
  returnStep?: number
  ret?: EncodedValue
  exception?: string
  children: CallNode[]
  depth: number
  active: boolean
}

export function buildCallTree(trace: Trace, upTo: number): CallNode[] {
  const roots: CallNode[] = []
  const byFid = new Map<number, CallNode>()
  const end = Math.min(upTo, trace.length - 1)
  for (let i = 0; i <= end; i++) {
    const s = trace.steps[i]
    const top = s.stack[s.stack.length - 1]
    if (!top) continue
    if (s.ev === 'call') {
      const node: CallNode = {
        fid: top.fid,
        fn: top.fn,
        args: top.locals,
        callStep: i,
        children: [],
        depth: s.stack.length - 1,
        active: true
      }
      byFid.set(top.fid, node)
      const caller = s.stack[s.stack.length - 2]
      const parent = caller ? byFid.get(caller.fid) : undefined
      if (parent) parent.children.push(node)
      else roots.push(node)
    } else if (s.ev === 'return') {
      const node = byFid.get(top.fid)
      if (node) {
        node.returnStep = i
        node.ret = s.ret
        node.active = false
      }
    } else if (s.ev === 'exception') {
      const node = byFid.get(top.fid)
      if (node && s.exc) node.exception = s.exc.type
    }
  }
  return roots
}

export function countCalls(nodes: CallNode[]): number {
  return nodes.reduce((n, c) => n + 1 + countCalls(c.children), 0)
}

/** True when some function calls itself (directly or indirectly) in the tree. */
export function hasRecursion(nodes: CallNode[], ancestors: string[] = []): boolean {
  return nodes.some((n) => ancestors.includes(n.fn) || hasRecursion(n.children, [...ancestors, n.fn]))
}
