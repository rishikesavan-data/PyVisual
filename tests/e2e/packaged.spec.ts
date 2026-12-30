/**
 * Tests an INSTALLED build. Set PYVISUAL_EXE to the installed PyVisual.exe, e.g.
 *   PYVISUAL_EXE="C:\...\PyVisual\PyVisual.exe" npx playwright test tests/e2e/packaged.spec.ts
 * The app is launched with a minimal PATH so the bundled runtime cannot come from PATH.
 */
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const exe = process.env.PYVISUAL_EXE
let app: ElectronApplication
let win: Page

test.skip(!exe, 'PYVISUAL_EXE not set')

test.beforeAll(async () => {
  if (!exe) return
  const sysRoot = process.env.SystemRoot ?? 'C:\\Windows'
  app = await electron.launch({
    executablePath: exe,
    env: {
      SystemRoot: sysRoot,
      PATH: `${sysRoot}\\System32`,
      LOCALAPPDATA: process.env.LOCALAPPDATA ?? '',
      USERPROFILE: process.env.USERPROFILE ?? '',
      APPDATA: process.env.APPDATA ?? '',
      TEMP: process.env.TEMP ?? '',
      PYVISUAL_E2E: '1',
      PYVISUAL_USER_DATA: mkdtempSync(join(tmpdir(), 'pyvisual-pkg-'))
    }
  })
  win = await app.firstWindow()
  await win.waitForSelector('.monaco-editor', { timeout: 30_000 })
})

test.afterAll(async () => {
  await app?.close()
})

test('packaged app is a packaged build and defaults to the bundled runtime', async () => {
  expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true)
  await expect(win.getByTestId('runtime-status')).toContainText('bundled', { timeout: 30_000 })
  await expect(win.getByTestId('runtime-status')).toContainText('3.13.17')
  const state = await win.evaluate(() => window.pyvisual.runtime.list())
  expect(state.active?.kind).toBe('bundled')
  expect(state.active?.path.toLowerCase()).toContain(String.raw`resources\python-runtime\python.exe`)
})

async function loadExample(name: string): Promise<void> {
  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name, exact: true }).click()
}

test('runs and traces programs with the bundled runtime (no PATH)', async () => {
  await loadExample('Recursion')
  await win.getByTestId('run-button').click()
  await expect(win.getByTestId('output-console')).toContainText('24', { timeout: 30_000 })
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 30_000 })
  await expect(win.getByTestId('step-counter')).toBeVisible()
  await win.getByRole('tab', { name: 'Execution Info' }).click()
  await expect(win.getByTestId('info-console')).toContainText('Bundled Python 3.13.17')
  await expect(win.getByTestId('info-console')).toContainText('job-object')
  await expect(win.getByTestId('info-console')).toContainText('audit-hook')
  if (process.env.PYVISUAL_SHOTS) await win.screenshot({ path: join(process.env.PYVISUAL_SHOTS, '09-packaged.png') })
})

test('can switch to a system interpreter and back', async () => {
  const state = await win.evaluate(() => window.pyvisual.runtime.list())
  const system = state.interpreters.find((i) => i.kind === 'system' && i.compatible)
  test.skip(!system, 'no system Python installed on this machine')
  await win.getByTestId('open-settings').click()
  await win.getByTestId('runtime-settings').getByText(system!.path, { exact: true }).click()
  await expect(win.getByTestId('active-interpreter')).toContainText('system')
  await expect(win.getByTestId('active-interpreter')).toContainText(system!.version)
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('runtime-status')).toContainText('system')
  await win.getByRole('tab', { name: 'Output' }).click()
  await loadExample('Variables')
  await win.getByTestId('run-button').click()
  await expect(win.getByTestId('output-console')).toContainText('30', { timeout: 30_000 })
  await win.getByTestId('open-settings').click()
  await win.getByTestId('runtime-pref-auto').click()
  await expect(win.getByTestId('active-interpreter')).toContainText('bundled')
  await win.keyboard.press('Escape')
})
