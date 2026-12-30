/**
 * Diagnostic logger. Writes to <userData>/logs/pyvisual.log.
 * Never pass source code, program output or credentials to this logger.
 */
import { app } from 'electron'
import { appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs'
import { join } from 'node:path'

let logFile: string | null = null
const MAX_BYTES = 2 * 1024 * 1024

function file(): string | null {
  if (logFile) return logFile
  try {
    const dir = join(app.getPath('userData'), 'logs')
    mkdirSync(dir, { recursive: true })
    logFile = join(dir, 'pyvisual.log')
    try {
      if (statSync(logFile).size > MAX_BYTES) renameSync(logFile, logFile + '.1')
    } catch {
      /* no previous log */
    }
  } catch {
    logFile = null
  }
  return logFile
}

function write(level: string, message: string, extra?: unknown): void {
  const line = `${new Date().toISOString()} [${level}] ${message}${
    extra === undefined ? '' : ' ' + (extra instanceof Error ? `${extra.name}: ${extra.message}` : safeJson(extra))
  }\n`
  if (!app.isPackaged) process.stdout.write(line)
  const target = file()
  if (target) {
    try {
      appendFileSync(target, line)
    } catch {
      /* logging must never throw */
    }
  }
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v).slice(0, 2000)
  } catch {
    return String(v)
  }
}

export const log = {
  info: (m: string, extra?: unknown) => write('info', m, extra),
  warn: (m: string, extra?: unknown) => write('warn', m, extra),
  error: (m: string, extra?: unknown) => write('error', m, extra)
}
