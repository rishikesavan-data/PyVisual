/** IPC handler registration. Every handler validates its sender and its input. */
import { app, dialog, ipcMain, BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { IPC, type AiChatRequest, type ExecStartRequest, type PyVisualApi } from '@shared/ipc'
import type { DeepPartial, Settings } from '@shared/settings'
import { assertTrustedSender, openExternalSafely } from '../security/policy'
import { getSettings, updateSettings } from '../services/settingsService'
import { getRuntimeState, probeInterpreter } from '../services/python/runtimeManager'
import { ExecutionService } from '../services/python/executionService'
import { AiService } from '../services/ai/aiService'
import { clearApiKey, encryptionAvailable, setApiKey } from '../services/credentialStore'
import { log } from '../services/logger'

const MAX_CODE_CHARS = 1_000_000

function handle<A extends unknown[], R>(channel: string, fn: (event: IpcMainInvokeEvent, ...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, async (event, ...args) => {
    assertTrustedSender(event)
    try {
      return await fn(event, ...(args as A))
    } catch (err) {
      log.error(`ipc ${channel} failed`, err)
      throw err
    }
  })
}

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
}

export interface Services {
  execution: ExecutionService
  ai: AiService
}

export function registerIpc(): Services {
  const execution = new ExecutionService((batch) => broadcast(IPC.execEvents, batch))
  const ai = new AiService((chunk) => broadcast(IPC.aiChunk, chunk))

  // -- runtime ---------------------------------------------------------------
  handle(IPC.runtimeList, () => getRuntimeState(false))
  handle(IPC.runtimeRefresh, () => getRuntimeState(true))
  handle(IPC.runtimeValidate, (_e, path: unknown) => {
    if (typeof path !== 'string' || path.length > 1000) throw new Error('Invalid path')
    return probeInterpreter(path, 'system', 'custom path')
  })
  handle(IPC.runtimeBrowse, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const opts = {
      title: 'Select a Python interpreter',
      properties: ['openFile' as const],
      filters: process.platform === 'win32' ? [{ name: 'Python', extensions: ['exe'] }] : []
    }
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  // -- execution -------------------------------------------------------------
  handle(IPC.execStart, async (_e, req: ExecStartRequest) => {
    if (!req || typeof req.code !== 'string' || (req.mode !== 'run' && req.mode !== 'trace')) {
      return { ok: false, error: 'Invalid execution request.' }
    }
    if (req.code.length > MAX_CODE_CHARS) return { ok: false, error: 'The program is too large to run.' }
    const state = await getRuntimeState(false)
    if (!state.active) return { ok: false, error: state.message ?? 'No Python interpreter available.' }
    return execution.start(req.code, req.mode, state.active, getSettings().limits)
  })
  handle(IPC.execStop, () => execution.stop())
  handle(IPC.execInput, (_e, runId: unknown, text: unknown) =>
    typeof runId === 'string' && typeof text === 'string' ? execution.input(runId, text) : false
  )
  handle(IPC.execCheck, async (_e, code: unknown) => {
    if (typeof code !== 'string' || code.length > MAX_CODE_CHARS) return { ok: true, unavailable: true }
    const state = await getRuntimeState(false)
    if (!state.active) return { ok: true, unavailable: true }
    return execution.check(code, state.active)
  })

  // -- settings --------------------------------------------------------------
  handle(IPC.settingsGet, () => getSettings())
  handle(IPC.settingsUpdate, (_e, patch: DeepPartial<Settings>) => updateSettings(patch))

  // -- AI ----------------------------------------------------------------------
  handle(IPC.aiStatus, () => ai.status(getSettings()))
  handle(IPC.aiModels, () => ai.models(getSettings()))
  handle(IPC.aiChat, (_e, req: AiChatRequest) => {
    if (!req || typeof req.requestId !== 'string') throw new Error('Invalid chat request')
    void ai.chat(req, getSettings())
  })
  handle(IPC.aiCancel, (_e, id: unknown) => {
    if (typeof id === 'string') ai.cancel(id)
  })
  handle(IPC.aiSetKey, (_e, key: unknown) => (typeof key === 'string' ? setApiKey(key) : { ok: false, error: 'Invalid key' }))
  handle(IPC.aiClearKey, () => clearApiKey())

  // -- app ---------------------------------------------------------------------
  handle(IPC.appInfo, () => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged,
    electron: process.versions.electron,
    credentialEncryption: encryptionAvailable()
  }))
  handle(IPC.openExternal, (_e, url: unknown) => {
    if (typeof url === 'string') openExternalSafely(url)
  })

  return { execution, ai }
}

export type { PyVisualApi }
