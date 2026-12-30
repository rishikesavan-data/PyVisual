#!/usr/bin/env node
/**
 * Downloads the official CPython "embeddable package" for Windows into
 * resources/python-runtime/, which electron-builder ships as the bundled runtime.
 *
 * Integrity: the archive is fetched over HTTPS from python.org, checked against a
 * pinned SHA-256, and python.exe's Authenticode signature (Python Software
 * Foundation) is verified. Nothing is installed system-wide.
 *
 * Usage: node scripts/fetch-python-runtime.mjs [--force]
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const VERSION = '3.13.17'
const SHA256 = '9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38'
const URL = `https://www.python.org/ftp/python/${VERSION}/python-${VERSION}-embed-amd64.zip`

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const target = join(root, 'resources', 'python-runtime')
const archive = join(root, 'resources', 'python-runtime.zip')
const force = process.argv.includes('--force')

function log(msg) {
  console.log(`[python-runtime] ${msg}`)
}

if (process.platform !== 'win32') {
  log('The bundled runtime is only packaged for Windows; skipping.')
  process.exit(0)
}

const marker = join(target, '.pyvisual-runtime.json')
if (!force && existsSync(marker)) {
  const info = JSON.parse(readFileSync(marker, 'utf8'))
  if (info.version === VERSION && info.sha256 === SHA256) {
    log(`Python ${VERSION} already present at ${target}`)
    process.exit(0)
  }
}

mkdirSync(dirname(archive), { recursive: true })
log(`Downloading ${URL}`)
const res = await fetch(URL)
if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`)
const bytes = Buffer.from(await res.arrayBuffer())
const digest = createHash('sha256').update(bytes).digest('hex')
if (digest !== SHA256) throw new Error(`SHA-256 mismatch: expected ${SHA256}, got ${digest}`)
log(`SHA-256 verified (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`)
writeFileSync(archive, bytes)

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
// Windows' own bsdtar (System32) extracts zip archives; avoid other `tar` binaries on PATH.
const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
execFileSync(tar, ['-xf', archive, '-C', target], { stdio: 'inherit' })
rmSync(archive, { force: true })

const exe = join(target, 'python.exe')
const sig = execFileSync(
  'powershell.exe',
  ['-NoProfile', '-Command', `$s = Get-AuthenticodeSignature -LiteralPath '${exe}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`],
  { encoding: 'utf8' }
).trim()
const [status, subject] = sig.split('|')
if (status !== 'Valid' || !/Python Software Foundation/.test(subject ?? '')) {
  throw new Error(`python.exe signature check failed: ${sig}`)
}
log(`Authenticode signature valid: ${subject}`)

const version = execFileSync(exe, ['-I', '-c', 'import sys; print("%d.%d.%d" % sys.version_info[:3])'], {
  encoding: 'utf8'
}).trim()
if (version !== VERSION) throw new Error(`Unexpected interpreter version ${version}`)

writeFileSync(marker, JSON.stringify({ version: VERSION, sha256: SHA256, source: URL }, null, 2))
log(`Bundled Python ${version} ready at ${target}`)
