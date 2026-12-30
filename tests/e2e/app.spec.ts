/**
 * End-to-end tests of the built Electron app (run `npm run build` first, or `npm run test:e2e`).
 * Set PYVISUAL_SHOTS=<dir> to save screenshots.
 */
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'

let app: ElectronApplication
let win: Page
const shots = process.env.PYVISUAL_SHOTS

async function shot(name: string): Promise<void> {
  if (shots) await win.screenshot({ path: join(shots, `${name}.png`) })
}

async function setCode(code: string): Promise<void> {
  // Replace the editor contents through Monaco's own API surface (keyboard).
  await win.click('.monaco-editor .view-lines')
  await win.keyboard.press('Control+A')
  await win.keyboard.press('Delete')
  // Type line by line; Monaco auto-indents, so strip leading whitespace and use explicit indentation via Home.
  for (const line of code.split('\n')) {
    await win.keyboard.press('Home')
    await win.keyboard.press('Shift+Home')
    await win.keyboard.press('Delete')
    await win.keyboard.insertText(line)
    await win.keyboard.press('Enter')
  }
}

test.beforeAll(async () => {
  app = await electron.launch({
    args: ['.'],
    env: { ...process.env, PYVISUAL_E2E: '1', PYVISUAL_USER_DATA: mkdtempSync(join(tmpdir(), 'pyvisual-e2e-')) }
  })
  win = await app.firstWindow()
  await win.waitForSelector('.monaco-editor', { timeout: 30_000 })
})

test.afterAll(async () => {
  await app?.close()
})

test('launches as a desktop window with all panels', async () => {
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  const prefs = await app.evaluate(({ BrowserWindow }) => {
    // getLastWebPreferences exists at runtime but is not in Electron's public typings
    const wc = BrowserWindow.getAllWindows()[0].webContents as unknown as {
      getLastWebPreferences(): { contextIsolation?: boolean; sandbox?: boolean; nodeIntegration?: boolean } | null
    }
    const wp = wc.getLastWebPreferences()
    return { contextIsolation: wp?.contextIsolation, sandbox: wp?.sandbox, nodeIntegration: wp?.nodeIntegration }
  })
  expect(prefs).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false })
  await expect(win.getByTestId('editor-panel')).toBeVisible()
  await expect(win.getByTestId('visualizer-panel')).toBeVisible()
  await expect(win.getByTestId('tutor-panel')).toBeVisible()
  await expect(win.getByTestId('bottom-panel')).toBeVisible()
  await expect(win.getByTestId('runtime-status')).toContainText('Python', { timeout: 30_000 })
  // renderer has no Node access
  expect(await win.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  expect(await win.evaluate(() => typeof window.pyvisual.exec.start)).toBe('function')
  await shot('01-launch')
})

test('does not persist code to web storage', async () => {
  const storage = await win.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    idb: (await indexedDB.databases()).length
  }))
  expect(storage).toEqual({ local: 0, session: 0, idb: 0 })
})

test('runs the default program and shows real output', async () => {
  await win.getByTestId('run-button').click()
  await expect(win.getByTestId('output-console')).toContainText('4! = 24', { timeout: 30_000 })
  await expect(win.getByTestId('output-console')).toContainText('Average: 88.75')
  await expect(win.getByTestId('exec-status')).toContainText('Finished')
})

test('debug records steps; navigation and memory view work', async () => {
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('step-counter')).toBeVisible({ timeout: 30_000 })
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 30_000 })
  await expect(win.getByTestId('current-line')).toHaveText('line 2')
  await win.getByTestId('step-forward').click()
  await win.getByTestId('step-forward').click()
  await expect(win.getByTestId('step-counter')).toContainText('step 3/')
  await win.getByTestId('step-back').click()
  await expect(win.getByTestId('step-counter')).toContainText('step 2/')
  // jump to the end via the slider and check the shared list reference (scores/best)
  const slider = win.getByTestId('step-slider')
  const max = await slider.getAttribute('max')
  await slider.fill(String(max))
  await expect(win.getByTestId('frame-global')).toContainText('scores')
  await expect(win.getByTestId('frame-global')).toContainText('best')
  await shot('02-memory-end')
})

test('visualizer tabs render for a recursion program', async () => {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'Recursion', exact: true }).click()
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 30_000 })
  const slider = win.getByTestId('step-slider')
  // move to the deepest call (factorial(1))
  await win.keyboard.press('F8') // continue to end (no breakpoints)
  await win.getByRole('tab', { name: 'Call Stack' }).click()
  await expect(win.getByTestId('call-stack')).toContainText('factorial(n=4)')
  await expect(win.getByTestId('call-stack')).toContainText('→ 24')
  await expect(win.getByTestId('call-stack')).toContainText('recursion')
  await slider.fill('12')
  await shot('03-call-stack')
  await win.getByRole('tab', { name: 'Variables' }).click()
  await expect(win.getByTestId('variable-inspector')).toContainText('n')
  await win.getByRole('tab', { name: 'Timeline' }).click()
  await expect(win.getByTestId('execution-timeline')).toContainText('call factorial()')
  await shot('04-timeline')
  await win.getByRole('tab', { name: 'Memory' }).click()
})

test('loop visualizer shows iterations', async () => {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'While loop', exact: true }).click()
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 30_000 })
  await win.getByTestId('step-slider').fill('5')
  await expect(win.getByTestId('loop-visualizer')).toContainText('while count < 4')
  await expect(win.getByTestId('loop-iteration')).toContainText('of 4')
  await shot('05-loop')
})

test('exceptions are reported with the failing line', async () => {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'Exceptions', exact: true }).click()
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('error-view').first()).toContainText('ZeroDivisionError', { timeout: 30_000 })
  await expect(win.getByTestId('error-view').first()).toContainText('line 4')
  await shot('06-exception')
})

test('stdin input works in run mode', async () => {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'Input', exact: true }).click()
  await win.getByTestId('run-button').click()
  await win.getByRole('tab', { name: 'Output' }).click()
  const input = win.getByTestId('stdin-input')
  await expect(input).toBeVisible({ timeout: 30_000 })
  await input.fill('Ada')
  await input.press('Enter')
  await expect(input).toBeVisible()
  await input.fill('2')
  await input.press('Enter')
  await expect(win.getByTestId('output-console')).toContainText('Hello, Ada', { timeout: 15_000 })
  await expect(win.getByTestId('exec-status')).toContainText('Finished')
})

test('infinite loops time out and can be stopped', async () => {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'Variables', exact: true }).click()
  await setCode('while True:\n    pass')
  await win.getByTestId('run-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Running', { timeout: 15_000 })
  await win.getByTestId('stop-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Stopped', { timeout: 15_000 })
  // the wall-clock timeout (enforced by the main process) kills runaway programs
  await win.evaluate(() => window.pyvisual.settings.update({ limits: { timeoutSeconds: 1 } }))
  await win.getByTestId('run-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Timed out', { timeout: 15_000 })
  await expect(win.getByTestId('output-console')).toContainText('infinite loop')
  await win.evaluate(() => window.pyvisual.settings.update({ limits: { timeoutSeconds: 10 } }))
})

test('large traces stay responsive (step limit, virtualized timeline)', async () => {
  await setCode('total = 0\nfor i in range(3000):\ntotal += i\nprint(total)')
  // fix indentation of the loop body that keyboard typing cannot express reliably
  await win.keyboard.press('Control+Home')
  await win.keyboard.press('ArrowDown')
  await win.keyboard.press('ArrowDown')
  await win.keyboard.press('Home')
  await win.keyboard.insertText('    ')
  const t0 = Date.now()
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 60_000 })
  const elapsed = Date.now() - t0
  await expect(win.getByTestId('step-counter')).toContainText('/5000+')
  await win.getByRole('tab', { name: 'Output' }).click()
  await win.getByTestId('step-slider').fill('4999')
  await win.getByRole('tab', { name: 'Timeline' }).click()
  const rows = await win.getByTestId('execution-timeline').locator('button').count()
  expect(rows).toBeLessThan(200) // only visible rows are rendered
  const t1 = Date.now()
  for (let i = 0; i < 20; i++) await win.getByTestId('step-back').click()
  expect(Date.now() - t1).toBeLessThan(5000)
  await win.getByTestId('output-console').isVisible()
  console.log(`5000-step trace recorded and rendered in ${elapsed} ms`)
  await win.getByRole('tab', { name: 'Memory' }).click()
})

test('settings dialog shows runtime options', async () => {
  await win.getByTestId('open-settings').click()
  await expect(win.getByTestId('runtime-settings')).toBeVisible()
  await expect(win.getByTestId('active-interpreter')).toContainText('Python')
  await shot('07-settings')
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('settings-dialog')).toBeHidden()
})

test('AI tutor reports provider state without sending anything automatically', async () => {
  await expect(win.getByTestId('ai-provider-badge')).toContainText('Local')
  await expect(win.getByTestId('tutor-messages')).not.toContainText('Thinking')
})

test('panels can be hidden and restored', async () => {
  await win.keyboard.press('Control+3')
  await expect(win.getByTestId('tutor-panel')).toBeHidden()
  await win.keyboard.press('Control+3')
  await expect(win.getByTestId('tutor-panel')).toBeVisible()
  await win.keyboard.press('Control+j')
  await expect(win.getByTestId('bottom-panel')).toBeHidden()
  await win.keyboard.press('Control+j')
  await expect(win.getByTestId('bottom-panel')).toBeVisible()
})
