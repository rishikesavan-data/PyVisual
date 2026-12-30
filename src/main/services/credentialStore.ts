/**
 * API key storage using Electron safeStorage (DPAPI on Windows).
 * The key never leaves the main process; the renderer only learns whether one exists.
 */
import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { log } from './logger'

const file = (): string => join(app.getPath('userData'), 'credentials.bin')

export function encryptionAvailable(): boolean {
  return safeStorage.isEncryptionAvailable()
}

export function setApiKey(key: string): { ok: boolean; error?: string } {
  const trimmed = key.trim()
  if (!trimmed || trimmed.length > 4096) return { ok: false, error: 'Invalid API key.' }
  if (!encryptionAvailable()) {
    return { ok: false, error: 'Secure credential storage is not available on this system; the key was not saved.' }
  }
  try {
    writeFileSync(file(), safeStorage.encryptString(trimmed))
    return { ok: true }
  } catch (err) {
    log.error('failed to store api key', err)
    return { ok: false, error: 'Could not save the API key.' }
  }
}

export function getApiKey(): string | null {
  try {
    if (!existsSync(file()) || !encryptionAvailable()) return null
    return safeStorage.decryptString(readFileSync(file()))
  } catch (err) {
    log.warn('failed to decrypt api key', err)
    return null
  }
}

export function hasApiKey(): boolean {
  return existsSync(file())
}

export function clearApiKey(): void {
  try {
    if (existsSync(file())) unlinkSync(file())
  } catch (err) {
    log.warn('failed to clear api key', err)
  }
}
