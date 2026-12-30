/**
 * AI provider abstraction. Requests run in the main process so API keys never
 * reach the renderer and no CORS relaxations are needed.
 *
 *  - Ollama: local inference via http://127.0.0.1:11434 (/api/tags, /api/chat NDJSON stream)
 *  - OpenAI-compatible: {baseUrl}/models and {baseUrl}/chat/completions (SSE stream)
 *
 * Cloud requests are refused unless the renderer passes `cloudConsent: true`,
 * which it only does after the user explicitly confirmed sending their code.
 */
import type { AiChatRequest, AiChunk, AiErrorCode, AiModelList, AiStatus, ChatMessage } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import { getApiKey, hasApiKey } from '../credentialStore'
import { log } from '../logger'

export class AiError extends Error {
  constructor(
    message: string,
    readonly code: AiErrorCode
  ) {
    super(message)
  }
}

export function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '')
    return host === 'localhost' || host === '::1' || /^127\./.test(host)
  } catch {
    return false
  }
}

export function validateBaseUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new AiError('The API endpoint is not a valid URL.', 'bad_config')
  }
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopbackUrl(url))) {
    throw new AiError('Cloud endpoints must use https:// (plain http is only allowed for localhost).', 'bad_config')
  }
  return url.replace(/\/+$/, '')
}

function networkError(err: unknown, provider: string): AiError {
  if (err instanceof AiError) return err
  const e = err as { name?: string; cause?: { code?: string }; message?: string }
  if (e?.name === 'AbortError') return new AiError('Request cancelled.', 'cancelled')
  const code = e?.cause?.code
  if (code === 'ECONNREFUSED') {
    return provider === 'ollama'
      ? new AiError('Ollama is not running. Start it (for example with `ollama serve`) and try again.', 'not_running')
      : new AiError('Could not connect to the AI endpoint (connection refused).', 'network')
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new AiError('Could not reach the AI endpoint. Check your internet connection.', 'network')
  return new AiError(`Network error while contacting the AI provider: ${e?.message ?? 'unknown error'}`, 'network')
}

async function httpError(res: Response, provider: string, model: string): Promise<AiError> {
  let body = ''
  try {
    body = (await res.text()).slice(0, 500)
  } catch {
    /* ignore */
  }
  if (res.status === 401 || res.status === 403) return new AiError('The API key was rejected (authentication failed).', 'auth')
  if (res.status === 429) return new AiError('Rate limit reached for this provider. Wait a moment and try again.', 'rate_limit')
  if (res.status === 404 || /model.*not found|not found.*model|does not exist/i.test(body)) {
    return new AiError(
      provider === 'ollama'
        ? `Model "${model}" is not installed in Ollama. Run \`ollama pull ${model}\` or pick another model.`
        : `The endpoint or model "${model}" was not found.`,
      'model_missing'
    )
  }
  return new AiError(`The AI provider returned an error (HTTP ${res.status}).`, 'server')
}

/** Yields complete lines from a streamed response body. */
async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      yield buf.slice(0, nl).replace(/\r$/, '')
      buf = buf.slice(nl + 1)
    }
  }
  if (buf.trim()) yield buf
}

export class AiService {
  private active = new Map<string, AbortController>()

  constructor(private readonly emit: (chunk: AiChunk) => void) {}

  async status(settings: Settings): Promise<AiStatus> {
    const ai = settings.ai
    if (ai.provider === 'ollama') {
      const list = await this.models(settings)
      const model = ai.ollama.model
      const ready = list.ok && !!model && list.models.includes(model)
      return {
        provider: 'ollama',
        local: true,
        ready,
        model,
        hasApiKey: false,
        detail: !list.ok
          ? list.error ?? 'Ollama unavailable'
          : !model
            ? list.models.length
              ? 'Select an Ollama model in Settings.'
              : 'No models installed. Run `ollama pull <model>`.'
            : ready
              ? `Ollama · ${model}`
              : `Model "${model}" is not installed.`
      }
    }
    const local = isLoopbackUrl(ai.cloud.baseUrl)
    const key = hasApiKey()
    const ready = !!ai.cloud.model && !!ai.cloud.baseUrl && (key || local)
    return {
      provider: 'openai-compatible',
      local,
      ready,
      model: ai.cloud.model,
      hasApiKey: key,
      detail: !ai.cloud.model
        ? 'Set a model name in Settings.'
        : !key && !local
          ? 'Add an API key in Settings.'
          : `${ai.cloud.label} · ${ai.cloud.model}`
    }
  }

  async models(settings: Settings): Promise<AiModelList> {
    const ai = settings.ai
    try {
      if (ai.provider === 'ollama') {
        const base = ai.ollama.baseUrl.replace(/\/+$/, '')
        const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(4000) })
        if (!res.ok) throw await httpError(res, 'ollama', '')
        const data = (await res.json()) as { models?: { name: string }[] }
        return { ok: true, models: (data.models ?? []).map((m) => m.name).sort() }
      }
      const base = validateBaseUrl(ai.cloud.baseUrl)
      const key = getApiKey()
      const res = await fetch(`${base}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
        signal: AbortSignal.timeout(8000)
      })
      if (!res.ok) throw await httpError(res, 'cloud', '')
      const data = (await res.json()) as { data?: { id: string }[] }
      return { ok: true, models: (data.data ?? []).map((m) => m.id).sort() }
    } catch (err) {
      const e = err instanceof AiError ? err : networkError(err, ai.provider)
      if (e.code === 'cancelled' || (err as Error)?.name === 'TimeoutError') {
        return { ok: false, models: [], error: ai.provider === 'ollama' ? 'Ollama did not respond.' : 'The endpoint did not respond.' }
      }
      return { ok: false, models: [], error: e.message }
    }
  }

  cancel(requestId: string): void {
    this.active.get(requestId)?.abort()
  }

  cancelAll(): void {
    for (const c of this.active.values()) c.abort()
  }

  async chat(req: AiChatRequest, settings: Settings): Promise<void> {
    const controller = new AbortController()
    this.active.set(req.requestId, controller)
    const ai = settings.ai
    const messages = sanitizeMessages(req.messages)
    try {
      if (ai.provider === 'ollama') {
        await this.chatOllama(req.requestId, messages, settings, controller.signal)
      } else {
        if (!isLoopbackUrl(ai.cloud.baseUrl) && !req.cloudConsent) {
          throw new AiError('Sending code to a cloud provider requires your confirmation.', 'consent_required')
        }
        await this.chatOpenAi(req.requestId, messages, settings, controller.signal)
      }
      this.emit({ requestId: req.requestId, type: 'done' })
    } catch (err) {
      const e = networkError(err, ai.provider)
      if (e.code !== 'cancelled') log.warn(`ai request failed (${ai.provider})`, { code: e.code })
      this.emit({ requestId: req.requestId, type: 'error', error: e.message, code: e.code })
    } finally {
      this.active.delete(req.requestId)
    }
  }

  private async chatOllama(id: string, messages: ChatMessage[], settings: Settings, signal: AbortSignal): Promise<void> {
    const { baseUrl, model } = settings.ai.ollama
    if (!model) throw new AiError('No Ollama model selected. Choose one in Settings → AI Tutor.', 'no_model')
    const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: true, options: { temperature: settings.ai.temperature } }),
      signal
    })
    if (!res.ok || !res.body) throw await httpError(res, 'ollama', model)
    for await (const line of lines(res.body)) {
      if (!line.trim()) continue
      let data: { message?: { content?: string }; error?: string; done?: boolean }
      try {
        data = JSON.parse(line)
      } catch {
        continue
      }
      if (data.error) throw new AiError(`Ollama error: ${data.error}`, /not found/i.test(data.error) ? 'model_missing' : 'server')
      const text = data.message?.content
      if (text) this.emit({ requestId: id, type: 'delta', text })
      if (data.done) break
    }
  }

  private async chatOpenAi(id: string, messages: ChatMessage[], settings: Settings, signal: AbortSignal): Promise<void> {
    const { model } = settings.ai.cloud
    const base = validateBaseUrl(settings.ai.cloud.baseUrl)
    if (!model) throw new AiError('No model configured for the cloud provider.', 'no_model')
    const key = getApiKey()
    if (!key && !isLoopbackUrl(base)) throw new AiError('No API key configured. Add one in Settings → AI Tutor.', 'auth')
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ model, messages, stream: true, temperature: settings.ai.temperature }),
      signal
    })
    if (!res.ok || !res.body) throw await httpError(res, 'cloud', model)
    for await (const line of lines(res.body)) {
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') break
      try {
        const data = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[]
          error?: { message?: string }
        }
        if (data.error) throw new AiError(`Provider error: ${data.error.message ?? 'unknown'}`, 'server')
        const text = data.choices?.[0]?.delta?.content
        if (text) this.emit({ requestId: id, type: 'delta', text })
      } catch (err) {
        if (err instanceof AiError) throw err
      }
    }
  }
}

function sanitizeMessages(messages: unknown): ChatMessage[] {
  if (!Array.isArray(messages)) throw new AiError('Invalid chat request.', 'bad_config')
  return messages.slice(-40).map((m) => {
    const role = (m as ChatMessage)?.role
    const content = (m as ChatMessage)?.content
    if ((role !== 'system' && role !== 'user' && role !== 'assistant') || typeof content !== 'string') {
      throw new AiError('Invalid chat message.', 'bad_config')
    }
    return { role, content: content.slice(0, 120_000) }
  })
}
