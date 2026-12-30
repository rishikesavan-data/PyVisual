/**
 * Preload bridge. Runs in an isolated, sandboxed context and exposes a narrow,
 * typed API as `window.pyvisual`. No Node.js primitives, no raw ipcRenderer.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type AiChunk, type ExecEventBatch, type PyVisualApi } from '../shared/ipc'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: PyVisualApi = {
  runtime: {
    list: () => ipcRenderer.invoke(IPC.runtimeList),
    refresh: () => ipcRenderer.invoke(IPC.runtimeRefresh),
    validate: (path) => ipcRenderer.invoke(IPC.runtimeValidate, path),
    browse: () => ipcRenderer.invoke(IPC.runtimeBrowse)
  },
  exec: {
    start: (req) => ipcRenderer.invoke(IPC.execStart, req),
    stop: () => ipcRenderer.invoke(IPC.execStop),
    input: (runId, text) => ipcRenderer.invoke(IPC.execInput, runId, text),
    check: (code) => ipcRenderer.invoke(IPC.execCheck, code),
    onEvents: (listener) => subscribe<ExecEventBatch>(IPC.execEvents, listener)
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    update: (patch) => ipcRenderer.invoke(IPC.settingsUpdate, patch)
  },
  ai: {
    status: () => ipcRenderer.invoke(IPC.aiStatus),
    models: () => ipcRenderer.invoke(IPC.aiModels),
    chat: (req) => ipcRenderer.invoke(IPC.aiChat, req),
    cancel: (requestId) => ipcRenderer.invoke(IPC.aiCancel, requestId),
    onChunk: (listener) => subscribe<AiChunk>(IPC.aiChunk, listener),
    setKey: (key) => ipcRenderer.invoke(IPC.aiSetKey, key),
    clearKey: () => ipcRenderer.invoke(IPC.aiClearKey)
  },
  app: {
    info: () => ipcRenderer.invoke(IPC.appInfo),
    openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url)
  }
}

contextBridge.exposeInMainWorld('pyvisual', api)
