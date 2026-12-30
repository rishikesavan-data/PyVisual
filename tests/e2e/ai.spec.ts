/**
 * AI tutor end-to-end test against a real local Ollama server.
 * Skipped automatically when Ollama is not reachable. Model: $PYVISUAL_OLLAMA_MODEL or the first installed model.
 */
import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let app: ElectronApplication
let win: Page
let model: string | null = null

test.beforeAll(async () => {
  try {
    const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(2000) })
    const data = (await res.json()) as { models: { name: string }[] }
    model = process.env.PYVISUAL_OLLAMA_MODEL ?? data.models[0]?.name ?? null
  } catch {
    model = null
  }
  if (!model) return
  app = await electron.launch({ args: ['.'], env: { ...process.env, PYVISUAL_E2E: '1', PYVISUAL_USER_DATA: mkdtempSync(join(tmpdir(), 'pyvisual-e2e-ai-')) } })
  win = await app.firstWindow()
  await win.waitForSelector('.monaco-editor')
})

test.afterAll(async () => {
  await app?.close()
})

test('explains recursion using the recorded trace (local Ollama)', async () => {
  test.skip(!model, 'Ollama is not running or has no models')
  test.setTimeout(240_000)
  await win.evaluate((m) => window.pyvisual.settings.update({ ai: { provider: 'ollama', ollama: { model: m } } }), model!)
  await win.getByTestId('open-settings').click()
  await win.keyboard.press('Escape') // closing settings refreshes the tutor status
  await expect(win.getByTestId('ai-provider-badge')).toContainText('Local')
  await expect(win.getByTestId('ai-not-ready')).toBeHidden({ timeout: 15_000 })

  await win.getByTestId('examples-button').click()
  await win.getByRole('button', { name: 'Recursion', exact: true }).click()
  await win.getByTestId('debug-button').click()
  await expect(win.getByTestId('exec-status')).toContainText('Finished', { timeout: 30_000 })
  await win.getByTestId('mode-explain-recursion').click()
  await expect(win.getByTestId('tutor-messages')).toContainText('sent: Code + execution trace')
  const answer = win.getByTestId('tutor-answer').last()
  await expect(answer).toBeVisible({ timeout: 180_000 })
  // wait for the stream to finish (input re-enabled)
  await expect(win.getByRole('button', { name: 'Stop generating' })).toBeHidden({ timeout: 180_000 })
  const text = (await answer.innerText()).toLowerCase()
  expect(text.length).toBeGreaterThan(80)
  expect(text).toMatch(/factorial|recurs/)
  expect(text).toMatch(/24/)
  if (process.env.PYVISUAL_SHOTS) await win.screenshot({ path: join(process.env.PYVISUAL_SHOTS, '08-ai-tutor.png') })

  // follow-up question in the same conversation
  await win.getByTestId('tutor-input').fill('What is the base case here?')
  await win.getByTestId('tutor-input').press('Enter')
  await expect(win.getByTestId('tutor-answer')).toHaveCount(2, { timeout: 180_000 })
  await expect(win.getByRole('button', { name: 'Stop generating' })).toBeHidden({ timeout: 180_000 })
  expect((await win.getByTestId('tutor-answer').last().innerText()).toLowerCase()).toMatch(/n == 1|n is 1|base case/)
})

test('OpenAI-compatible provider streams via SSE (Ollama /v1 on loopback)', async () => {
  test.skip(!model, 'Ollama is not running or has no models')
  test.setTimeout(240_000)
  await win.evaluate(
    (m) =>
      window.pyvisual.settings.update({
        ai: { provider: 'openai-compatible', cloud: { label: 'Ollama OpenAI API', baseUrl: 'http://127.0.0.1:11434/v1', model: m } }
      }),
    model!
  )
  await win.getByRole('button', { name: 'Clear conversation' }).click()
  await win.getByTestId('open-settings').click()
  await win.keyboard.press('Escape')
  // loopback endpoints count as local: no consent dialog, "Local" badge
  await expect(win.getByTestId('ai-provider-badge')).toContainText('Local')
  await win.getByTestId('tutor-input').fill('In one sentence, what does print do?')
  await win.getByTestId('tutor-input').press('Enter')
  await expect(win.getByTestId('tutor-answer').last()).toBeVisible({ timeout: 180_000 })
  await expect(win.getByRole('button', { name: 'Stop generating' })).toBeHidden({ timeout: 180_000 })
  expect((await win.getByTestId('tutor-answer').last().innerText()).length).toBeGreaterThan(10)
})

test('cloud endpoints require explicit consent and network errors are handled', async () => {
  test.skip(!model, 'runs with the AI suite')
  await win.evaluate(() =>
    window.pyvisual.settings.update({
      ai: { provider: 'openai-compatible', cloud: { label: 'Test Cloud', baseUrl: 'https://pyvisual-test.invalid/v1', model: 'gpt-test' } }
    })
  )
  // a direct IPC call without consent is refused by the main process
  const refused = await win.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const off = window.pyvisual.ai.onChunk((c) => {
          if (c.requestId === 'no-consent' && c.type === 'error') {
            off()
            resolve(c.code)
          }
        })
        void window.pyvisual.ai.chat({ requestId: 'no-consent', messages: [{ role: 'user', content: 'hi' }], cloudConsent: false })
      })
  )
  expect(refused).toBe('consent_required')

  await win.getByRole('button', { name: 'Clear conversation' }).click()
  await win.getByTestId('mode-explain-code').click()
  await expect(win.getByRole('dialog', { name: /cloud AI provider/ })).toBeVisible()
  await win.getByRole('button', { name: 'Cancel' }).click()
  await expect(win.getByTestId('tutor-answer')).toHaveCount(0)
  await win.getByTestId('mode-explain-code').click()
  await win.getByTestId('cloud-consent-allow').click()
  // no key configured -> a clear, user-facing error rather than a crash
  await expect(win.getByTestId('tutor-messages')).toContainText(/API key|Could not reach|Network error/, { timeout: 30_000 })
  await expect(win.getByTestId('ai-provider-badge')).toContainText('Cloud')
})
