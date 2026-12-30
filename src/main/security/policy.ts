/** Window / session hardening applied to every PyVisual window. */
import { app, session, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'

const DEV_URL = process.env['ELECTRON_RENDERER_URL']

/** Content-Security-Policy for the renderer. Monaco needs blob: workers and inline styles. */
export function contentSecurityPolicy(): string {
  const devConnect = DEV_URL ? ` ${new URL(DEV_URL).origin} ws://${new URL(DEV_URL).host}` : ''
  return [
    "default-src 'self'",
    `script-src 'self'${DEV_URL ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    `connect-src 'self'${devConnect}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'"
  ].join('; ')
}

export function installSessionPolicy(): void {
  const ses = session.defaultSession
  ses.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [contentSecurityPolicy()]
      }
    })
  })
  // The renderer never needs camera, microphone, notifications, etc.
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
}

export function hardenWindow(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) event.preventDefault()
  })
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())
}

export function isAppUrl(url: string): boolean {
  if (DEV_URL && url.startsWith(DEV_URL)) return true
  return url.startsWith('file://')
}

/** Reject IPC from anything other than our own top-level renderer. */
export function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? ''
  if (!isAppUrl(url) || event.senderFrame?.parent) {
    throw new Error('Untrusted IPC sender')
  }
}

export function openExternalSafely(url: string): void {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') void shell.openExternal(parsed.toString())
  } catch {
    /* ignore malformed */
  }
}

export function isDev(): boolean {
  return !app.isPackaged
}
