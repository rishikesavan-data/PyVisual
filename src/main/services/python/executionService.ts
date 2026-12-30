/**
 * Runs user programs in a dedicated Python child process.
 *
 * Isolation measures applied here (see SECURITY.md for the full model):
 *  - a fresh per-run working directory under the OS temp folder, deleted afterwards
 *  - a minimal environment (no inherited variables, so no tokens/keys leak in)
 *  - `-I -B` isolated mode: no user site-packages, no PYTHON* env vars, no .pyc writes
 *  - wall-clock timeout (paused while the program waits for input) + process-tree kill
 *  - protocol size limit; malformed lines are dropped and reported
 * The Python side additionally applies a Windows Job Object and an audit hook.
 * The child has no access to Electron IPC: it only talks JSON over stdio to this module.
 */
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ExecEventBatch, ExecStartResult, PythonInterpreter, SyntaxCheckResult } from '@shared/ipc'
import {
  isRuntimeMessage,
  type ExecutionEvent,
  type ExecutionMode,
  type ProcessEndReason,
  type RuntimeMessage
} from '@shared/protocol'
import type { ExecutionLimits } from '@shared/settings'
import { launcherPath } from './runtimeManager'
import { log } from '../logger'

const MAX_PROTOCOL_BYTES = 256 * 1024 * 1024
const MAX_LINE_CHARS = 32 * 1024 * 1024
const FLUSH_MS = 30
const FLUSH_COUNT = 400

interface Run {
  id: string
  child: ChildProcessWithoutNullStreams
  dir: string
  started: number
  buffer: string
  bytes: number
  queue: ExecutionEvent[]
  flushTimer: NodeJS.Timeout | null
  timeoutTimer: NodeJS.Timeout | null
  remainingMs: number
  runningSince: number | null
  waitingForInput: boolean
  sawDone: boolean
  endReason: ProcessEndReason | null
  malformedReported: number
  stderr: string
}

export function sandboxEnv(interpreter: string, dir: string): NodeJS.ProcessEnv {
  const pyDir = dirname(interpreter)
  const sysRoot = process.env.SystemRoot ?? process.env.SYSTEMROOT ?? 'C:\\Windows'
  const env: NodeJS.ProcessEnv = {
    PYTHONIOENCODING: 'utf-8',
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONNOUSERSITE: '1',
    TEMP: dir,
    TMP: dir,
    TMPDIR: dir,
    HOME: dir,
    USERPROFILE: dir,
    LANG: 'C.UTF-8'
  }
  if (process.platform === 'win32') {
    env.SystemRoot = sysRoot
    env.WINDIR = sysRoot
    // Conda-style installs need Library\bin for extension-module DLLs.
    env.PATH = [pyDir, join(pyDir, 'Library', 'bin'), join(pyDir, 'DLLs'), join(sysRoot, 'System32')].join(';')
  } else {
    env.PATH = [pyDir, '/usr/bin', '/bin'].join(':')
  }
  return env
}

export function pythonArgs(): string[] {
  return ['-I', '-B', '-X', 'utf8', '-u', launcherPath()]
}

function killTree(pid: number | undefined): void {
  if (!pid) return
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => undefined)
  } else {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* already gone */
    }
  }
}

function removeDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch (err) {
    log.warn('could not remove run directory', err)
  }
}

export class ExecutionService {
  private run: Run | null = null
  private checkChild: ChildProcessWithoutNullStreams | null = null

  constructor(private readonly send: (batch: ExecEventBatch) => void) {}

  get activeRunId(): string | null {
    return this.run?.id ?? null
  }

  start(code: string, mode: ExecutionMode, interpreter: PythonInterpreter, limits: ExecutionLimits): ExecStartResult {
    this.stop()
    let dir: string
    try {
      dir = mkdtempSync(join(tmpdir(), 'pyvisual-run-'))
    } catch (err) {
      log.error('mkdtemp failed', err)
      return { ok: false, error: 'Could not create a temporary folder for the run.' }
    }
    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(interpreter.path, pythonArgs(), {
        cwd: dir,
        env: sandboxEnv(interpreter.path, dir),
        windowsHide: true,
        stdio: 'pipe'
      })
    } catch (err) {
      removeDir(dir)
      log.error('spawn failed', err)
      return { ok: false, error: `Could not start Python (${interpreter.path}).` }
    }
    const run: Run = {
      id: randomUUID(),
      child,
      dir,
      started: Date.now(),
      buffer: '',
      bytes: 0,
      queue: [],
      flushTimer: null,
      timeoutTimer: null,
      remainingMs: limits.timeoutSeconds * 1000,
      runningSince: null,
      waitingForInput: false,
      sawDone: false,
      endReason: null,
      malformedReported: 0,
      stderr: ''
    }
    this.run = run
    log.info(`run ${run.id} started`, { mode, python: interpreter.version, kind: interpreter.kind, chars: code.length })

    this.push(run, {
      t: 'host_started',
      runId: run.id,
      mode,
      python: interpreter.version,
      runtimeKind: interpreter.kind
    })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.onStdout(run, chunk))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      // Interpreter-level stderr (user stderr is captured via the protocol).
      if (run.stderr.length < 64 * 1024) {
        run.stderr += chunk
        this.push(run, { t: 'host_stderr', s: chunk.slice(0, 64 * 1024) })
      }
    })
    child.on('error', (err) => {
      log.error(`run ${run.id} process error`, err)
      if (!run.endReason) run.endReason = 'spawn_failed'
      run.stderr += err.message
    })
    child.on('close', (codeNum) => this.onClose(run, codeNum))
    child.stdin.on('error', () => undefined) // EPIPE after the process exits

    const config = JSON.stringify({
      code,
      mode,
      limits: {
        memoryMb: limits.memoryMb,
        cpuSeconds: limits.cpuSeconds,
        maxOutputChars: limits.maxOutputChars,
        maxSteps: limits.maxSteps,
        maxDepth: limits.maxDepth,
        maxItems: limits.maxItems,
        maxObjects: limits.maxObjects
      }
    })
    child.stdin.write(config + '\n')
    this.resumeTimeout(run)
    return { ok: true, runId: run.id }
  }

  stop(): void {
    const run = this.run
    if (!run) return
    if (!run.endReason) run.endReason = 'stopped'
    this.terminate(run)
  }

  input(runId: string, text: string): boolean {
    const run = this.run
    if (!run || run.id !== runId || run.endReason) return false
    run.child.stdin.write(text.replace(/[\r\n]+/g, ' ').slice(0, 100_000) + '\n')
    run.waitingForInput = false
    this.resumeTimeout(run)
    return true
  }

  /** Compile-only syntax check; superseded checks are killed. */
  check(code: string, interpreter: PythonInterpreter): Promise<SyntaxCheckResult> {
    this.checkChild?.kill()
    return new Promise((resolve) => {
      let dir: string
      try {
        dir = mkdtempSync(join(tmpdir(), 'pyvisual-check-'))
      } catch {
        resolve({ ok: true, unavailable: true })
        return
      }
      const child = spawn(interpreter.path, pythonArgs(), {
        cwd: dir,
        env: sandboxEnv(interpreter.path, dir),
        windowsHide: true,
        stdio: 'pipe'
      })
      this.checkChild = child
      let out = ''
      const timer = setTimeout(() => child.kill(), 5000)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (c: string) => {
        if (out.length < 1_000_000) out += c
      })
      child.stdin.on('error', () => undefined)
      child.on('error', () => undefined)
      child.on('close', () => {
        clearTimeout(timer)
        if (this.checkChild === child) this.checkChild = null
        removeDir(dir)
        const msgs = out
          .split('\n')
          .filter(Boolean)
          .map((l) => {
            try {
              return JSON.parse(l) as RuntimeMessage
            } catch {
              return null
            }
          })
        const err = msgs.find((m) => m?.t === 'error')
        const done = msgs.find((m) => m?.t === 'done')
        if (err && err.t === 'error') {
          resolve({
            ok: false,
            error: {
              msg: `${err.type}: ${err.msg}`,
              line: err.line ?? null,
              col: err.col ?? null,
              endLine: err.endLine ?? null,
              endCol: err.endCol ?? null
            }
          })
        } else resolve({ ok: true, unavailable: !done })
      })
      child.stdin.end(JSON.stringify({ code, mode: 'check' }) + '\n')
    })
  }

  shutdown(): void {
    this.stop()
    this.checkChild?.kill()
  }

  // ---------------------------------------------------------------------------
  private onStdout(run: Run, chunk: string): void {
    run.bytes += chunk.length
    if (run.bytes > MAX_PROTOCOL_BYTES) {
      if (!run.endReason) run.endReason = 'output_limit'
      this.terminate(run)
      return
    }
    run.buffer += chunk
    let nl: number
    while ((nl = run.buffer.indexOf('\n')) >= 0) {
      const line = run.buffer.slice(0, nl)
      run.buffer = run.buffer.slice(nl + 1)
      if (line.trim()) this.onLine(run, line)
    }
    if (run.buffer.length > MAX_LINE_CHARS) {
      this.malformed(run, run.buffer.slice(0, 120))
      run.buffer = ''
    }
  }

  private onLine(run: Run, line: string): void {
    let msg: unknown
    try {
      msg = JSON.parse(line)
    } catch {
      this.malformed(run, line.slice(0, 120))
      return
    }
    if (!isRuntimeMessage(msg)) {
      this.malformed(run, line.slice(0, 120))
      return
    }
    if (msg.t === 'input_request') {
      run.waitingForInput = true
      this.pauseTimeout(run)
    } else if (msg.t === 'done') {
      run.sawDone = true
    }
    this.push(run, msg)
    if (msg.t === 'input_request' || msg.t === 'done' || msg.t === 'error') this.flush(run)
  }

  private malformed(run: Run, sample: string): void {
    if (run.malformedReported++ < 5) this.push(run, { t: 'host_malformed', sample })
  }

  private push(run: Run, event: ExecutionEvent): void {
    run.queue.push(event)
    if (run.queue.length >= FLUSH_COUNT) this.flush(run)
    else if (!run.flushTimer) run.flushTimer = setTimeout(() => this.flush(run), FLUSH_MS)
  }

  private flush(run: Run): void {
    if (run.flushTimer) {
      clearTimeout(run.flushTimer)
      run.flushTimer = null
    }
    if (!run.queue.length) return
    const events = run.queue
    run.queue = []
    this.send({ runId: run.id, events })
  }

  private resumeTimeout(run: Run): void {
    if (run.timeoutTimer || run.endReason) return
    run.runningSince = Date.now()
    run.timeoutTimer = setTimeout(
      () => {
        if (!run.endReason) run.endReason = 'timeout'
        this.terminate(run)
      },
      Math.max(0, run.remainingMs)
    )
  }

  private pauseTimeout(run: Run): void {
    if (run.timeoutTimer) clearTimeout(run.timeoutTimer)
    run.timeoutTimer = null
    if (run.runningSince !== null) run.remainingMs -= Date.now() - run.runningSince
    run.runningSince = null
  }

  private terminate(run: Run): void {
    this.pauseTimeout(run)
    try {
      run.child.kill()
    } catch {
      /* ignore */
    }
    killTree(run.child.pid)
  }

  private onClose(run: Run, code: number | null): void {
    this.pauseTimeout(run)
    if (run.buffer.trim()) this.onLine(run, run.buffer)
    run.buffer = ''
    let reason: ProcessEndReason = run.endReason ?? (run.sawDone ? 'completed' : 'crashed')
    let detail: string | undefined
    if (reason === 'crashed') {
      detail = describeCrash(code, run.stderr)
    } else if (reason === 'spawn_failed') {
      detail = run.stderr.slice(0, 500)
    }
    if (reason === 'completed' && code !== 0 && code !== null) {
      reason = 'crashed'
      detail = describeCrash(code, run.stderr)
    }
    this.push(run, { t: 'host_exit', reason, code, detail, wallMs: Date.now() - run.started })
    this.flush(run)
    removeDir(run.dir)
    log.info(`run ${run.id} ended`, { reason, code, ms: Date.now() - run.started })
    if (this.run === run) this.run = null
  }
}

function describeCrash(code: number | null, stderr: string): string {
  if (code === null) return 'The Python process was terminated.'
  const unsigned = code < 0 ? code + 0x100000000 : code
  if (unsigned === 0xc0000017 || unsigned === 0xc00000fd) return 'The program ran out of memory or stack space.'
  if (unsigned === 0xc000013a) return 'The program was interrupted.'
  if (/MemoryError/.test(stderr)) return 'The program ran out of memory.'
  return `Python exited unexpectedly (exit code ${code}). It may have hit the CPU time limit.`
}

