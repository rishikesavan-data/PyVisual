import { app, BrowserWindow } from 'electron'
import { createMainWindow } from './windows/mainWindow'
import { installSessionPolicy } from './security/policy'
import { registerIpc, type Services } from './ipc/register'
import { log } from './services/logger'

let services: Services | null = null

// Test isolation: e2e runs use a throwaway profile instead of the real settings.
if (process.env.PYVISUAL_USER_DATA) app.setPath('userData', process.env.PYVISUAL_USER_DATA)

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  process.on('uncaughtException', (err) => log.error('uncaught exception in main process', err))
  process.on('unhandledRejection', (err) => log.error('unhandled rejection in main process', err))

  app.whenReady().then(() => {
    app.setAppUserModelId('com.pyvisual.app')
    installSessionPolicy()
    services = registerIpc()
    createMainWindow()
    log.info(`PyVisual ${app.getVersion()} started`, { packaged: app.isPackaged, electron: process.versions.electron })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('render-process-gone', (_e, _wc, details) => log.error('renderer process gone', details))
  app.on('child-process-gone', (_e, details) => log.error('child process gone', details))

  app.on('before-quit', () => {
    services?.execution.shutdown()
    services?.ai.cancelAll()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
