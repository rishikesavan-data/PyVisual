/**
 * Offline Python IntelliSense for Monaco: keywords, builtins with signatures,
 * snippets, identifiers defined in the current document, and common methods
 * after a dot. Purely static; no code is executed.
 */
import type * as Monaco from 'monaco-editor/editor/editor.api'

const KEYWORDS = [
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
  'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'match',
  'case', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield'
]

export const BUILTINS: Record<string, string> = {
  print: 'print(*values, sep=" ", end="\\n") — write values to the output',
  input: 'input(prompt="") -> str — read a line typed by the user',
  len: 'len(obj) -> int — number of items in a container',
  range: 'range(stop) / range(start, stop[, step]) — sequence of integers',
  int: 'int(x=0) -> int — convert to an integer',
  float: 'float(x=0.0) -> float — convert to a floating-point number',
  str: 'str(object="") -> str — text representation',
  bool: 'bool(x) -> bool — truth value',
  list: 'list(iterable=()) -> list — mutable sequence',
  dict: 'dict(**kwargs) -> dict — key/value mapping',
  set: 'set(iterable=()) -> set — unordered collection of unique items',
  tuple: 'tuple(iterable=()) -> tuple — immutable sequence',
  sum: 'sum(iterable, start=0) — add up numbers',
  min: 'min(iterable) / min(a, b, ...) — smallest item',
  max: 'max(iterable) / max(a, b, ...) — largest item',
  abs: 'abs(x) — absolute value',
  round: 'round(number, ndigits=None) — round a number',
  sorted: 'sorted(iterable, key=None, reverse=False) -> list — new sorted list',
  reversed: 'reversed(seq) — reverse iterator',
  enumerate: 'enumerate(iterable, start=0) — pairs of (index, item)',
  zip: 'zip(*iterables) — iterate several sequences in parallel',
  map: 'map(function, iterable) — apply a function to every item',
  filter: 'filter(function, iterable) — keep items where function is true',
  any: 'any(iterable) -> bool — True if any item is true',
  all: 'all(iterable) -> bool — True if all items are true',
  isinstance: 'isinstance(obj, class_or_tuple) -> bool',
  type: 'type(obj) — the type of an object',
  id: 'id(obj) -> int — identity of an object',
  open: 'open(file, mode="r") — open a file (limited to the session folder)',
  chr: 'chr(i) -> str — character for a Unicode code point',
  ord: 'ord(c) -> int — Unicode code point of a character',
  divmod: 'divmod(a, b) -> (a // b, a % b)',
  pow: 'pow(base, exp, mod=None)',
  hex: 'hex(x) -> str', bin: 'bin(x) -> str', oct: 'oct(x) -> str',
  iter: 'iter(obj) — get an iterator', next: 'next(iterator[, default]) — next item',
  hasattr: 'hasattr(obj, name) -> bool', getattr: 'getattr(obj, name[, default])', setattr: 'setattr(obj, name, value)',
  super: 'super() — proxy to the parent class', object: 'object — base of all classes',
  Exception: 'Exception — base class for errors', ValueError: 'ValueError', TypeError: 'TypeError',
  KeyError: 'KeyError', IndexError: 'IndexError', ZeroDivisionError: 'ZeroDivisionError'
}

const METHODS: Record<string, string> = {
  append: 'list.append(x) — add an item to the end', extend: 'list.extend(iterable)', insert: 'list.insert(i, x)',
  pop: 'list.pop([i]) / dict.pop(key) — remove and return', remove: 'list.remove(x) — remove first occurrence',
  sort: 'list.sort(key=None, reverse=False) — sort in place', reverse: 'list.reverse() — reverse in place',
  index: 'seq.index(x)', count: 'seq.count(x)', copy: 'copy() — shallow copy', clear: 'clear() — remove all items',
  keys: 'dict.keys()', values: 'dict.values()', items: 'dict.items() — (key, value) pairs', get: 'dict.get(key, default=None)',
  update: 'dict.update(other) / set.update(iterable)', setdefault: 'dict.setdefault(key, default)', add: 'set.add(x)',
  discard: 'set.discard(x)', union: 'set.union(other)', intersection: 'set.intersection(other)',
  split: 'str.split(sep=None)', join: 'str.join(iterable)', strip: 'str.strip()', lower: 'str.lower()',
  upper: 'str.upper()', replace: 'str.replace(old, new)', startswith: 'str.startswith(prefix)',
  endswith: 'str.endswith(suffix)', find: 'str.find(sub)', format: 'str.format(*args, **kwargs)',
  isdigit: 'str.isdigit()', isalpha: 'str.isalpha()', title: 'str.title()', capitalize: 'str.capitalize()'
}

const SNIPPETS: [string, string, string][] = [
  ['def', 'def ${1:name}(${2:params}):\n\t${3:pass}', 'Function definition'],
  ['for', 'for ${1:item} in ${2:iterable}:\n\t${3:pass}', 'For loop'],
  ['fori', 'for ${1:i} in range(${2:10}):\n\t${3:pass}', 'For loop over range'],
  ['while', 'while ${1:condition}:\n\t${2:pass}', 'While loop'],
  ['if', 'if ${1:condition}:\n\t${2:pass}', 'If statement'],
  ['ifelse', 'if ${1:condition}:\n\t${2:pass}\nelse:\n\t${3:pass}', 'If / else'],
  ['class', 'class ${1:Name}:\n\tdef __init__(self${2:, value}):\n\t\t${3:self.value = value}', 'Class definition'],
  ['try', 'try:\n\t${1:pass}\nexcept ${2:Exception} as ${3:e}:\n\t${4:print(e)}', 'Try / except'],
  ['main', 'if __name__ == "__main__":\n\t${1:main()}', 'Main guard'],
  ['listcomp', '[${1:x} for ${1:x} in ${2:iterable}]', 'List comprehension']
]

/** Names defined in the document: functions, classes, assignments, loop targets, params, imports. */
export function documentIdentifiers(text: string): Map<string, 'function' | 'class' | 'variable' | 'module'> {
  const out = new Map<string, 'function' | 'class' | 'variable' | 'module'>()
  for (const m of text.matchAll(/^\s*def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/gm)) {
    out.set(m[1], 'function')
    for (const p of m[2].split(',')) {
      const name = p.trim().replace(/^\*+/, '').split(/[:=]/)[0].trim()
      if (/^[A-Za-z_]\w*$/.test(name) && !out.has(name)) out.set(name, 'variable')
    }
  }
  for (const m of text.matchAll(/^\s*class\s+([A-Za-z_]\w*)/gm)) out.set(m[1], 'class')
  for (const m of text.matchAll(/^\s*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?:[+\-*/%&|^]|\/\/|\*\*)?=(?!=)/gm)) {
    for (const n of m[1].split(',')) if (!out.has(n.trim())) out.set(n.trim(), 'variable')
  }
  for (const m of text.matchAll(/^\s*for\s+([A-Za-z_][\w\s,]*?)\s+in\s/gm)) {
    for (const n of m[1].split(',')) if (/^[A-Za-z_]\w*$/.test(n.trim()) && !out.has(n.trim())) out.set(n.trim(), 'variable')
  }
  for (const m of text.matchAll(/^\s*import\s+([\w.]+)(?:\s+as\s+(\w+))?/gm)) out.set(m[2] ?? m[1].split('.')[0], 'module')
  for (const m of text.matchAll(/^\s*from\s+[\w.]+\s+import\s+(.+)$/gm)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.replace(/[()]/g, '').trim()
      if (name && /^[A-Za-z_]\w*$/.test(name)) out.set(name, 'variable')
    }
  }
  for (const k of KEYWORDS) out.delete(k)
  return out
}

let registered = false

export function registerPythonIntelliSense(monaco: typeof Monaco): void {
  if (registered) return
  registered = true
  const K = monaco.languages.CompletionItemKind

  monaco.languages.setLanguageConfiguration('python', {
    comments: { lineComment: '#', blockComment: ['"""', '"""'] },
    brackets: [
      ['{', '}'],
      ['[', ']'],
      ['(', ')']
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"', notIn: ['string'] },
      { open: "'", close: "'", notIn: ['string', 'comment'] }
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'" }
    ],
    onEnterRules: [
      {
        beforeText: /^\s*(?:def|class|for|if|elif|else|while|try|with|finally|except|async|match|case)\b.*:\s*(#.*)?$/,
        action: { indentAction: monaco.languages.IndentAction.Indent }
      },
      {
        beforeText: /^\s+(?:pass|return|raise|break|continue)\b.*$/,
        action: { indentAction: monaco.languages.IndentAction.Outdent }
      }
    ],
    folding: { offSide: true, markers: { start: /^\s*#\s*region\b/, end: /^\s*#\s*endregion\b/ } }
  })

  monaco.languages.registerCompletionItemProvider('python', {
    triggerCharacters: ['.'],
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position)
      const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn)
      const before = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1)
      if (/\.\s*$/.test(before)) {
        return {
          suggestions: Object.entries(METHODS).map(([name, doc]) => ({
            label: name,
            kind: K.Method,
            insertText: name,
            detail: doc,
            range
          }))
        }
      }
      if (/#/.test(before) || /^\s*(?:def|class)\s+$/.test(before)) return { suggestions: [] }
      const suggestions: Monaco.languages.CompletionItem[] = []
      for (const k of KEYWORDS) suggestions.push({ label: k, kind: K.Keyword, insertText: k, range, sortText: '3' + k })
      for (const [name, doc] of Object.entries(BUILTINS)) {
        suggestions.push({ label: name, kind: K.Function, insertText: name, detail: doc, range, sortText: '2' + name })
      }
      for (const [name, kind] of documentIdentifiers(model.getValue())) {
        if (name === word.word) continue
        suggestions.push({
          label: name,
          kind: kind === 'function' ? K.Function : kind === 'class' ? K.Class : kind === 'module' ? K.Module : K.Variable,
          insertText: name,
          detail: `defined in this file (${kind})`,
          range,
          sortText: '1' + name
        })
      }
      for (const [label, body, doc] of SNIPPETS) {
        suggestions.push({
          label,
          kind: K.Snippet,
          insertText: body,
          insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
          detail: doc,
          range,
          sortText: '4' + label
        })
      }
      return { suggestions }
    }
  })

  monaco.languages.registerHoverProvider('python', {
    provideHover(model, position) {
      const word = model.getWordAtPosition(position)
      if (!word) return null
      const doc = BUILTINS[word.word]
      if (!doc) return null
      return {
        range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn),
        contents: [{ value: '```python\n' + doc.split(' — ')[0] + '\n```' }, { value: doc.split(' — ')[1] ?? '' }]
      }
    }
  })
}
