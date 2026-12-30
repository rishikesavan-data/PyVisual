/**
 * Builds the context sent to the AI tutor.
 *
 * The context is split into clearly labelled sections so the model can tell:
 *   [TRACE]   facts recorded from the real execution (authoritative)
 *   [STATIC]  the source code itself (inference only)
 *   [GENERAL] general Python knowledge
 * Only what the selected mode needs is included, and every section is size-bounded.
 */
import type { ErrorMessage } from '@shared/protocol'
import type { ChatMessage } from '@shared/ipc'
import type { Trace } from '../python/traceModel'
import { formatValue } from '../python/format'
import { variableRows } from '../python/variables'
import { buildCallTree, type CallNode } from '../python/callTree'
import { loopViews } from '../python/loops'

export type TutorMode =
  | 'explain-code'
  | 'explain-execution'
  | 'find-errors'
  | 'hint'
  | 'explain-variables'
  | 'explain-functions'
  | 'explain-recursion'
  | 'ask'

export const MODE_LABELS: Record<TutorMode, string> = {
  'explain-code': 'Explain Code',
  'explain-execution': 'Explain Execution',
  'find-errors': 'Find Logic Errors',
  hint: 'Give Me a Hint',
  'explain-variables': 'Explain Variables',
  'explain-functions': 'Explain Functions',
  'explain-recursion': 'Explain Recursion',
  ask: 'Ask Anything'
}

export const MODE_NEEDS_TRACE: Record<TutorMode, boolean> = {
  'explain-code': false,
  'explain-execution': true,
  'find-errors': false,
  hint: false,
  'explain-variables': true,
  'explain-functions': true,
  'explain-recursion': true,
  ask: false
}

export interface TutorContextInput {
  mode: TutorMode
  question: string
  code: string
  selection: string
  cursorLine: number
  trace: Trace | null
  /** False when the editor code differs from the code that produced the trace. */
  traceMatchesCode: boolean
  currentStep: number
  error: ErrorMessage | null
  output: string
  hintLevel: number
}

export const LIMITS = {
  codeChars: 12_000,
  outputChars: 2_000,
  stepWindow: 12,
  variableHistory: 60,
  callEvents: 60,
  valueChars: 160
}

export const SYSTEM_PROMPT = `You are PyVisual's Python tutor, a patient programming instructor for learners.
Your goal is understanding, not just answers.

Ground rules:
- Each user message contains a CONTEXT block with labelled sections.
  [TRACE] sections were recorded from actually running the program: they are facts.
  [STATIC] sections are the source code: anything you conclude from them alone is inference.
- Never invent runtime values. Only state a variable value, output or execution order if it appears in a [TRACE] section.
  If the trace does not contain what is needed, say so and suggest running the program in Debug mode.
- When you make a claim, make its basis clear: "the trace shows…", "reading the code, …", or "in Python generally, …".
- Refer to source lines as "line N".
- Use Markdown. Put code in fenced \`\`\`python blocks. Keep explanations concise and concrete; use small examples.
- Do not rewrite the user's whole program. Suggest focused changes and explain why.`

const MODE_INSTRUCTIONS: Record<TutorMode, string> = {
  'explain-code':
    'Explain what the code does, step by step at a conceptual level. If a selection is given, focus on the selected code and how it fits into the program.',
  'explain-execution':
    'Explain how the program actually executed, using the [TRACE] facts: the order lines ran, what changed, and why. Focus on the steps around the current step.',
  'find-errors':
    'Look for logic errors, edge cases and bugs. For each issue: point to the line, explain the problem and why it happens, and describe how to fix it in words or a minimal snippet. Do not rewrite the whole program. If the trace shows an exception, explain its cause first. If you find no clear bug, say so.',
  hint: 'Give a single progressive hint toward solving the user\'s problem or fixing their bug. Do NOT reveal the full solution or complete code.',
  'explain-variables':
    'Explain how the variables change during execution, using the recorded variable history. Point out when names refer to the same object (shared references) and when objects are mutated versus rebound.',
  'explain-functions':
    'Explain the function calls: arguments passed, local variables, scopes (local vs global), and return values, using the recorded calls.',
  'explain-recursion':
    'Explain the recursion: each recursive call with its arguments, how the call stack grows, the base case, and how return values flow back as the stack unwinds. Use the recorded call tree.',
  ask: 'Answer the user\'s question about their program or about Python.'
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + `… [truncated, ${s.length - n} more chars]` : s
}

export function numberedCode(code: string, focusLine: number | null, maxChars = LIMITS.codeChars): string {
  const lines = code.split('\n')
  const width = String(lines.length).length
  const render = (from: number, to: number): string =>
    lines
      .slice(from, to)
      .map((l, i) => `${String(from + i + 1).padStart(width)} | ${l}`)
      .join('\n')
  const full = render(0, lines.length)
  if (full.length <= maxChars) return full
  // Keep a window around the focus line when the program is large.
  const center = Math.max(0, (focusLine ?? 1) - 1)
  let from = center
  let to = center + 1
  while ((from > 0 || to < lines.length) && render(from, to).length < maxChars) {
    if (from > 0) from--
    if (to < lines.length) to++
  }
  return `[showing lines ${from + 1}-${to} of ${lines.length}]\n` + render(from, to)
}

function describeStack(trace: Trace, index: number): string {
  const step = trace.steps[index]
  const resolve = trace.resolver(index)
  return [...step.stack]
    .reverse()
    .map((f, i) => {
      const vars = f.locals.map(([n, v]) => `${n} = ${formatValue(v, resolve, LIMITS.valueChars)}`).join('; ')
      return `${i === 0 ? '→ ' : '  '}${f.module ? 'global scope' : f.fn + '()'} at line ${f.line}: ${vars || '(no variables)'}`
    })
    .join('\n')
}

function describeStep(trace: Trace, i: number): string {
  const s = trace.steps[i]
  const resolve = trace.resolver(i)
  let text = `#${i} line ${s.line} ${s.ev}${s.fn !== '<module>' ? ` in ${s.fn}()` : ''}`
  if (s.ev === 'return' && s.ret) text += ` → returns ${formatValue(s.ret, resolve, LIMITS.valueChars)}`
  if (s.ev === 'exception' && s.exc) text += ` → raises ${s.exc.type}: ${s.exc.msg}`
  const changes = variableRows(trace, i)
    .filter((r) => r.status !== 'same')
    .map((r) => (r.status === 'deleted' ? `del ${r.name}` : `${r.name} = ${r.preview}${r.status === 'mutated' ? ' (mutated)' : ''}`))
  if (changes.length && s.ev !== 'call') text += ` | ${changes.join(', ')}`
  return text
}

function variableHistory(trace: Trace, upTo: number): string {
  const entries: string[] = []
  for (let i = 0; i <= upTo && entries.length < LIMITS.variableHistory; i++) {
    for (const r of variableRows(trace, i)) {
      if (r.status === 'same') continue
      const where = r.scopeKind === 'global' ? 'global' : `${r.scope}()`
      entries.push(
        `step ${i} (line ${trace.steps[i].line}): ${where} ${r.name} ${r.status === 'new' ? '=' : r.status === 'deleted' ? 'deleted' : r.status === 'mutated' ? 'mutated →' : '→'} ${r.status === 'deleted' ? '' : r.preview}`
      )
    }
  }
  return entries.slice(0, LIMITS.variableHistory).join('\n')
}

function sharedReferences(trace: Trace, index: number): string {
  const step = trace.steps[index]
  const owners = new Map<string, string[]>()
  for (const f of step.stack) {
    for (const [name, v] of f.locals) {
      if (v.t !== 'ref') continue
      const obj = trace.heap.get(v.id, index)
      if (!obj || obj.k === 'function' || obj.k === 'class' || obj.k === 'module') continue
      const label = `${f.module ? '' : f.fn + '.'}${name}`
      owners.set(v.id, [...(owners.get(v.id) ?? []), label])
    }
  }
  return [...owners.values()]
    .filter((names) => names.length > 1)
    .map((names) => `${names.join(' and ')} refer to the same object`)
    .join('\n')
}

function describeCalls(nodes: CallNode[], trace: Trace, budget = { n: LIMITS.callEvents }, indent = ''): string {
  const out: string[] = []
  for (const n of nodes) {
    if (budget.n-- <= 0) {
      out.push(`${indent}… (more calls omitted)`)
      break
    }
    const resolve = trace.resolver(n.callStep)
    const args = n.args.map(([k, v]) => `${k}=${formatValue(v, resolve, 60)}`).join(', ')
    const ret =
      n.ret && n.returnStep !== undefined
        ? ` → returned ${formatValue(n.ret, trace.resolver(n.returnStep), 60)} (step ${n.returnStep})`
        : n.exception
          ? ` → raised ${n.exception}`
          : n.active
            ? ' → still running at the current step'
            : ''
    out.push(`${indent}${n.fn}(${args}) [called at step ${n.callStep}]${ret}`)
    if (n.children.length) out.push(describeCalls(n.children, trace, budget, indent + '  '))
  }
  return out.filter(Boolean).join('\n')
}

export function buildContext(input: TutorContextInput): string {
  const { mode, trace, error } = input
  const sections: string[] = []
  const hasTrace = !!trace && trace.length > 0 && input.traceMatchesCode
  const step = hasTrace ? trace!.steps[Math.min(input.currentStep, trace!.length - 1)] : null
  const focus = step?.line ?? error?.line ?? input.cursorLine

  sections.push(`[STATIC] Source code (main.py):\n\`\`\`\n${numberedCode(input.code, focus)}\n\`\`\``)
  if (input.selection.trim()) {
    sections.push(`[STATIC] The user selected this code:\n\`\`\`\n${clip(input.selection, 3000)}\n\`\`\``)
  }

  if (!trace || trace.length === 0) {
    sections.push('[TRACE] No execution trace is available (the program has not been run in Debug mode). Do not state runtime values.')
  } else if (!input.traceMatchesCode) {
    sections.push('[TRACE] The code was edited after the last Debug run, so the recorded trace is out of date and is not included. Do not state runtime values; suggest re-running Debug.')
  } else if (step) {
    const i = input.currentStep
    const t = trace
    sections.push(
      `[TRACE] Recorded execution: ${t.length} steps${t.truncated ? ' (trace truncated at the step limit)' : ''}. ` +
        `The user is viewing step ${i} of ${t.length - 1}: line ${step.line}, event "${step.ev}"` +
        (step.fn !== '<module>' ? ` in ${step.fn}()` : '') +
        (step.ev === 'return' && step.ret ? `, returning ${formatValue(step.ret, t.resolver(i), LIMITS.valueChars)}` : '') +
        '.'
    )
    sections.push(`[TRACE] Call stack and variables at step ${i} (innermost first):\n${describeStack(t, i)}`)
    const shared = sharedReferences(t, i)
    if (shared) sections.push(`[TRACE] Shared references at step ${i}:\n${shared}`)
    const loops = loopViews(t, i)
    if (loops.length) {
      sections.push(
        '[TRACE] Active loops at this step:\n' +
          loops
            .map((l) => `line ${l.info.line} ${l.info.kind} loop: ${l.atHeader ? `${l.iteration} iteration(s) completed, header being evaluated` : `in iteration ${l.iteration}`}${l.total !== undefined ? ` (the loop runs ${l.total} times in total)` : ''}`)
            .join('\n')
      )
    }

    const wantsWindow = mode === 'explain-execution' || mode === 'ask' || mode === 'find-errors' || mode === 'hint'
    if (wantsWindow) {
      const from = Math.max(0, i - LIMITS.stepWindow)
      const to = Math.min(t.length - 1, i + Math.floor(LIMITS.stepWindow / 2))
      const lines: string[] = []
      for (let j = from; j <= to; j++) lines.push((j === i ? '>> ' : '   ') + describeStep(t, j))
      sections.push(`[TRACE] Execution steps ${from}-${to} (">>" marks the current step):\n${lines.join('\n')}`)
    }
    if (mode === 'explain-variables') {
      sections.push(`[TRACE] Variable history up to step ${i}:\n${variableHistory(t, i) || '(no changes yet)'}`)
    }
    if (mode === 'explain-functions' || mode === 'explain-recursion' || mode === 'ask') {
      const tree = buildCallTree(t, mode === 'ask' ? i : t.length - 1)
      const text = describeCalls(tree, t)
      if (text) sections.push(`[TRACE] Function calls recorded${mode === 'ask' ? ` up to step ${i}` : ' (whole run)'}:\n${text}`)
      else if (mode !== 'ask') sections.push('[TRACE] No function calls were recorded in this run.')
    }
  }

  if (error) {
    const tb = error.traceback.map((f) => `line ${f.line} in ${f.fn}: ${f.text}`).join('\n')
    sections.push(
      `[TRACE] The last run raised ${error.type}: ${error.msg}${error.line ? ` at line ${error.line}` : ''}` +
        (tb ? `\nTraceback (user code):\n${tb}` : '')
    )
  }
  if (input.output && (hasTrace || error)) {
    sections.push(`[TRACE] Program output${hasTrace ? ' up to the current step' : ''}:\n\`\`\`\n${clip(input.output, LIMITS.outputChars)}\n\`\`\``)
  }

  let task = MODE_INSTRUCTIONS[mode]
  if (mode === 'hint') {
    task += ` This is hint #${input.hintLevel} for this session: ${
      input.hintLevel <= 1
        ? 'give a gentle nudge about where to look.'
        : input.hintLevel === 2
          ? 'be more specific about what concept or line is involved.'
          : 'be quite direct about the change needed, but still let the user write the code.'
    }`
  }
  return `CONTEXT\n\n${sections.join('\n\n')}\n\nTASK (${MODE_LABELS[mode]}): ${task}`
}

export interface TurnRecord {
  role: 'user' | 'assistant'
  /** For user turns: what the user typed (or the mode label); context is NOT kept in history. */
  content: string
}

/**
 * Assemble the chat request: system prompt, the last few turns WITHOUT their old
 * context blocks, and the new user turn carrying a fresh context.
 */
export function buildMessages(history: TurnRecord[], input: TutorContextInput, maxHistory = 8): ChatMessage[] {
  const recent = history.slice(-maxHistory).map((t) => ({ role: t.role, content: clip(t.content, 6000) }))
  const question = input.question.trim() || `Please help: ${MODE_LABELS[input.mode]}.`
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...recent,
    { role: 'user', content: `${buildContext(input)}\n\nUSER QUESTION: ${question}` }
  ]
}
