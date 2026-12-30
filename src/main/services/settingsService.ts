/** Settings persistence in <userData>/settings.json. Source code is never stored here. */
import { app } from 'electron'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, mergeSettings, type DeepPartial, type Settings } from '@shared/settings'
import { log } from './logger'

let current: Settings | null = null

function path(): string {
  return join(app.getPath('userData'), 'settings.json')
}

export function getSettings(): Settings {
  if (current) return current
  try {
    current = mergeSettings(DEFAULT_SETTINGS, JSON.parse(readFileSync(path(), 'utf8')))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') log.warn('settings unreadable, using defaults', err)
    current = structuredClone(DEFAULT_SETTINGS)
  }
  return current
}

export function updateSettings(patch: DeepPartial<Settings>): Settings {
  current = mergeSettings(getSettings(), patch)
  try {
    const tmp = path() + '.tmp'
    writeFileSync(tmp, JSON.stringify(current, null, 2), 'utf8')
    renameSync(tmp, path())
  } catch (err) {
    log.error('failed to persist settings', err)
  }
  return current
}
