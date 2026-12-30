/** Python-style rendering of encoded values. */
import type { EncodedValue, HeapObject } from '@shared/protocol'
import type { Resolver } from './traceModel'

export function pyStr(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'"
  const body = s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\r/g, '\\r')
  return quote + (quote === "'" ? body.replace(/'/g, "\\'") : body) + quote
}

export function formatScalar(v: EncodedValue): string | null {
  switch (v.t) {
    case 'none':
      return 'None'
    case 'bool':
      return v.v ? 'True' : 'False'
    case 'int':
      return String(v.v)
    case 'float': {
      if (typeof v.v === 'string') return v.v
      return Number.isInteger(v.v) ? v.v.toFixed(1) : String(v.v)
    }
    case 'complex':
      return v.v
    case 'str':
      return pyStr(v.v) + (v.cut ? `… (${v.len} chars)` : '')
    default:
      return null
  }
}

export function formatValue(v: EncodedValue, resolve: Resolver, maxLen = 120, seen: Set<string> = new Set()): string {
  const scalar = formatScalar(v)
  if (scalar !== null) return clip(scalar, maxLen)
  if (v.t !== 'ref') return '?'
  if (seen.has(v.id)) return '[...]'
  const obj = resolve(v.id)
  if (!obj) return '<object>'
  seen.add(v.id)
  const inner = (x: EncodedValue): string => formatValue(x, resolve, maxLen, seen)
  let text: string
  switch (obj.k) {
    case 'list':
      text = `[${obj.items.map(inner).join(', ')}${obj.cut ? ', …' : ''}]`
      break
    case 'tuple':
      text = `(${obj.items.map(inner).join(', ')}${obj.items.length === 1 ? ',' : ''}${obj.cut ? ', …' : ''})`
      break
    case 'set':
      text = obj.items.length ? `{${obj.items.map(inner).join(', ')}${obj.cut ? ', …' : ''}}` : 'set()'
      break
    case 'dict':
      text = `{${obj.entries.map(([k, val]) => `${inner(k)}: ${inner(val)}`).join(', ')}${obj.cut ? ', …' : ''}}`
      break
    case 'function':
      text = obj.builtin ? `<built-in ${obj.name}>` : `<function ${obj.name}(${obj.params.join(', ')})>`
      break
    case 'class':
      text = `<class '${obj.name}'>`
      break
    case 'module':
      text = `<module '${obj.name}'>`
      break
    case 'instance':
      text = `${obj.type}(${obj.attrs.map(([n, val]) => `${n}=${inner(val)}`).join(', ')})`
      break
    case 'other':
      text = obj.repr
      break
    case 'elided':
      text = `<${obj.type} …>`
      break
  }
  seen.delete(v.id)
  return clip(text, maxLen)
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

export function typeName(v: EncodedValue, resolve: Resolver): string {
  if (v.t === 'ref') return resolve(v.id)?.type ?? 'object'
  if (v.t === 'none') return 'NoneType'
  return v.t
}

export function shortId(id: string): string {
  // CPython ids are addresses; show a compact hex form for readability.
  try {
    return '0x' + BigInt(id).toString(16).slice(-6)
  } catch {
    return id.slice(-6)
  }
}

export function objectSummary(obj: HeapObject): string {
  switch (obj.k) {
    case 'list':
    case 'tuple':
    case 'set':
    case 'dict':
      return `${obj.type} · ${obj.len} item${obj.len === 1 ? '' : 's'}`
    case 'function':
      return 'function'
    case 'class':
      return 'class'
    case 'instance':
      return `${obj.type} instance`
    default:
      return obj.type
  }
}
