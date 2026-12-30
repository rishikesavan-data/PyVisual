/**
 * Python Runtime Manager.
 *
 * Discovers system interpreters (py launcher, PEP 514 registry entries, PATH and
 * well-known install folders), locates the bundled runtime by absolute path
 * (never via PATH) and resolves which interpreter the next run uses.
 * Interpreters are only ever *probed* (`python -I -c ...`); nothing is installed,
 * modified or overwritten.
 */
import { app } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import type { PythonInterpreter, RuntimeState } from '@shared/ipc'
import type { RuntimeKind } from '@shared/protocol'
import { getSettings } from '../settingsService'
import { log } from '../logger'

export const MIN_PYTHON: [number, number] = [3, 9]

const PROBE =
  'import sys,json;print(json.dumps({"v":"%d.%d.%d"%sys.version_info[:3],"exe":sys.executable,' +
  '"impl":sys.implementation.name,"maj":sys.version_info[0],"min":sys.version_info[1]}))'

/** Directory containing launch.py and the pyvisual_runtime package. */
export function runtimeScriptsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'python') : join(app.getAppPath(), 'python')
}

export function launcherPath(): string {
  return join(runtimeScriptsDir(), 'launch.py')
}

/** Absolute path of the bundled interpreter (may not exist in development). */
export function bundledInterpreterPath(): string {
  const exe = process.platform === 'win32' ? 'python.exe' : join('bin', 'python3')
  return app.isPackaged
    ? join(process.resourcesPath, 'python-runtime', exe)
    : join(app.getAppPath(), 'resources', 'python-runtime', exe)
}

function run(file: string, args: string[], timeout = 6000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout, windowsHide: true, encoding: 'utf8', maxBuffer: 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(stdout))
    )
  })
}

export async function probeInterpreter(path: string, kind: RuntimeKind, source: string): Promise<PythonInterpreter> {
  const base: PythonInterpreter = { path, version: '', kind, source, compatible: false }
  if (!path || !existsSync(path)) return { ...base, problem: 'File not found' }
  try {
    const out = await run(path, ['-I', '-c', PROBE])
    const info = JSON.parse(out.trim().split(/\r?\n/).pop() ?? '{}') as {
      v: string
      exe: string
      impl: string
      maj: number
      min: number
    }
    const ok =
      info.impl === 'cpython' && (info.maj > MIN_PYTHON[0] || (info.maj === MIN_PYTHON[0] && info.min >= MIN_PYTHON[1]))
    return {
      ...base,
      path: kind === 'bundled' ? path : info.exe || path,
      version: info.v,
      compatible: ok,
      problem: ok ? undefined : `PyVisual needs CPython ${MIN_PYTHON.join('.')} or newer (found ${info.impl} ${info.v})`
    }
  } catch (err) {
    return { ...base, problem: `Could not start interpreter: ${(err as Error).message.split('\n')[0]}` }
  }
}

async function candidatesFromPyLauncher(): Promise<string[]> {
  try {
    const out = await run('py', ['-0p'])
    return out
      .split(/\r?\n/)
      .map((l) => l.trim().match(/([A-Za-z]:\\.*python(?:w)?\.exe)\s*$/i)?.[1])
      .filter((p): p is string => !!p && !/pythonw\.exe$/i.test(p))
  } catch {
    return []
  }
}

async function candidatesFromRegistry(): Promise<string[]> {
  const found: string[] = []
  for (const hive of ['HKCU', 'HKLM', 'HKLM\\SOFTWARE\\WOW6432Node']) {
    const key = hive.includes('\\') ? `${hive}\\Python` : `${hive}\\Software\\Python`
    try {
      const out = await run('reg', ['query', key, '/s', '/v', 'ExecutablePath'])
      for (const m of out.matchAll(/ExecutablePath\s+REG_SZ\s+(.+python\.exe)/gi)) found.push(m[1].trim())
    } catch {
      /* key absent */
    }
  }
  return found
}

async function candidatesFromPath(): Promise<string[]> {
  if (process.platform !== 'win32') {
    const out: string[] = []
    for (const name of ['python3', 'python']) {
      try {
        out.push((await run('which', [name])).trim())
      } catch {
        /* not found */
      }
    }
    return out
  }
  try {
    const out = await run('where', ['python'])
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

function candidatesFromKnownFolders(): string[] {
  if (process.platform !== 'win32') return ['/usr/bin/python3', '/usr/local/bin/python3', '/opt/homebrew/bin/python3']
  const out: string[] = []
  const local = process.env.LOCALAPPDATA ?? ''
  const home = process.env.USERPROFILE ?? ''
  const roots = [join(local, 'Programs', 'Python'), 'C:\\', process.env.ProgramFiles ?? 'C:\\Program Files']
  for (const root of roots) {
    try {
      for (const d of readdirSync(root)) if (/^Python3\d+/i.test(d)) out.push(join(root, d, 'python.exe'))
    } catch {
      /* folder absent */
    }
  }
  for (const d of ['anaconda3', 'miniconda3', 'Anaconda3', 'Miniconda3']) out.push(join(home, d, 'python.exe'))
  out.push(join(local, 'Python', 'bin', 'python.exe'))
  return out
}

function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0)
  return 0
}

interface Discovery {
  system: PythonInterpreter[]
  bundled: PythonInterpreter | null
}
let cache: Discovery | null = null
let inflight: Promise<Discovery> | null = null

async function discover(): Promise<Discovery> {
  const t0 = Date.now()
  const sources: [string, string[]][] = [
    ['py launcher', await candidatesFromPyLauncher()],
    ['registry', await candidatesFromRegistry()],
    ['PATH', await candidatesFromPath()],
    ['known folder', candidatesFromKnownFolders()]
  ]
  const bundledPath = normalize(bundledInterpreterPath()).toLowerCase()
  const seenCandidates = new Set<string>()
  const probes: Promise<PythonInterpreter>[] = []
  for (const [source, list] of sources) {
    for (const p of list) {
      const key = normalize(p).toLowerCase()
      if (seenCandidates.has(key) || key === bundledPath || !existsSync(p)) continue
      seenCandidates.add(key)
      probes.push(probeInterpreter(p, 'system', source))
    }
  }
  const results = await Promise.all(probes)
  const system: PythonInterpreter[] = []
  const seenExe = new Set<string>()
  for (const r of results) {
    // Skip broken Microsoft Store aliases silently; keep other failures visible.
    if (!r.version && /WindowsApps/i.test(r.path)) continue
    const key = normalize(r.path).toLowerCase()
    if (seenExe.has(key) || key === bundledPath) continue
    seenExe.add(key)
    system.push(r)
  }
  system.sort((a, b) => Number(b.compatible) - Number(a.compatible) || compareVersions(a.version, b.version))
  const bundled = existsSync(bundledInterpreterPath())
    ? await probeInterpreter(bundledInterpreterPath(), 'bundled', 'bundled with PyVisual')
    : null
  log.info(`runtime discovery: ${system.length} system interpreter(s), bundled=${bundled?.compatible ?? false}`, {
    ms: Date.now() - t0
  })
  return { system, bundled }
}

export async function getRuntimeState(refresh = false): Promise<RuntimeState> {
  let current = cache
  if (!current || refresh) {
    // Concurrent callers share one discovery run.
    inflight ??= discover().finally(() => (inflight = null))
    current = cache = await inflight
  }
  const { system, bundled } = current
  const settings = getSettings()
  const bundledOk = bundled?.compatible ? bundled : null
  const bestSystem = system.find((i) => i.compatible) ?? null
  let active: PythonInterpreter | null = null
  let message: string | undefined
  const pref = settings.runtime.preference

  if (pref === 'bundled') {
    active = bundledOk
    if (!active) message = 'The bundled Python runtime is not available in this build.'
  } else if (pref === 'system') {
    const chosen = settings.runtime.systemPath
    const match = chosen ? system.find((i) => normalize(i.path).toLowerCase() === normalize(chosen).toLowerCase()) : null
    const custom = chosen && !match ? await probeInterpreter(chosen, 'system', 'custom path') : null
    if (custom && custom.compatible && !system.some((i) => i.path === custom.path)) system.push(custom)
    active = match?.compatible ? match : custom?.compatible ? custom : null
    if (!active) {
      active = bestSystem ?? bundledOk
      message = chosen
        ? `The selected interpreter (${chosen}) is not usable; using ${active ? active.path : 'nothing'} instead.`
        : 'No system interpreter selected; using the best available.'
    }
  } else {
    // auto: packaged builds prefer the bundled runtime; development prefers system Python.
    active = app.isPackaged ? (bundledOk ?? bestSystem) : (bestSystem ?? bundledOk)
  }
  if (!active && !message) {
    message = 'No compatible Python interpreter found. Install Python 3.9+ or use a build that bundles Python.'
  }
  return {
    interpreters: bundled ? [bundled, ...system] : system,
    active,
    bundledAvailable: !!bundledOk,
    bundledPath: bundledInterpreterPath(),
    isPackaged: app.isPackaged,
    message
  }
}
