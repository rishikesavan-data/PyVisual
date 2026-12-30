import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import { app } from 'electron'
import { hardenWindow } from '../security/policy'
import { log } from '../services/logger'

export function createMainWindow(): BrowserWindow {
  const { workAreaSize } = screen.getPrimaryDisplay()
  const win = new BrowserWindow({
    width: Math.min(1600, Math.round(workAreaSize.width * 0.92)),
    height: Math.min(1000, Math.round(workAreaSize.height * 0.92)),
    minWidth: 1100,
    minHeight: 680,
    show: false,
    title: 'PyVisual',
    backgroundColor: '#09090B',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      devTools: true
    }
  })
  win.setMenuBarVisibility(false)
  hardenWindow(win)
  // Automated test runs show the window without stealing keyboard focus from the user.
  win.once('ready-to-show', () => (process.env.PYVISUAL_E2E === '1' ? win.showInactive() : win.show()))

  // Development diagnostics: surface renderer errors (e.g. CSP violations) in the main log.
  if (!app.isPackaged) {
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error') log.warn(`renderer: ${event.message.slice(0, 300)}`)
    })
  }

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}
