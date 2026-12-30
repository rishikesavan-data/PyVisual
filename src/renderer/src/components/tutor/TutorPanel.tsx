import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Bot,
  Send,
  Square,
  Trash2,
  Laptop,
  Cloud,
  Settings,
  Lightbulb,
  FileCode2,
  PlayCircle,
  SearchCheck,
  Variable,
  FunctionSquare,
  Repeat,
  MessageCircleQuestion,
  CircleAlert,
  Loader2,
  ShieldAlert
} from 'lucide-react'
import { useTutorStore, type TutorMessage } from '../../store/tutorStore'
import { useLayoutStore } from '../../store/layoutStore'
import { useExecutionStore } from '../../store/executionStore'
import { useEditorStore } from '../../store/editorStore'
import { MODE_LABELS, MODE_NEEDS_TRACE, type TutorMode } from '../../services/ai/contextBuilder'
import { PanelFrame, IconButton, Badge, cx } from '../common/ui'

const MODES: { id: TutorMode; icon: typeof Bot }[] = [
  { id: 'explain-code', icon: FileCode2 },
  { id: 'explain-execution', icon: PlayCircle },
  { id: 'find-errors', icon: SearchCheck },
  { id: 'hint', icon: Lightbulb },
  { id: 'explain-variables', icon: Variable },
  { id: 'explain-functions', icon: FunctionSquare },
  { id: 'explain-recursion', icon: Repeat },
  { id: 'ask', icon: MessageCircleQuestion }
]

export function TutorPanel(): React.JSX.Element {
  const messages = useTutorStore((s) => s.messages)
  const status = useTutorStore((s) => s.status)
  const statusLoading = useTutorStore((s) => s.statusLoading)
  const active = useTutorStore((s) => s.activeRequest)
  const pendingCloud = useTutorStore((s) => s.pendingCloud)
  const { ask, cancel, clear, refreshStatus, confirmCloud } = useTutorStore.getState()
  const openSettings = useLayoutStore((s) => s.setSettingsOpen)
  const settingsOpen = useLayoutStore((s) => s.settingsOpen)
  const traceLen = useExecutionStore((s) => s.trace.length)
  const tracedCode = useExecutionStore((s) => s.tracedCode)
  const code = useEditorStore((s) => s.code)
  const selection = useEditorStore((s) => s.selection)
  const [text, setText] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const hasFreshTrace = traceLen > 0 && tracedCode === code

  useEffect(() => {
    if (!settingsOpen) void refreshStatus()
  }, [settingsOpen, refreshStatus])

  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const send = (): void => {
    if (!text.trim() || active) return
    void ask('ask', text)
    setText('')
  }

  return (
    <PanelFrame
      title="AI Tutor"
      icon={Bot}
      accent="ai"
      testId="tutor-panel"
      actions={
        <>
          <ProviderBadge loading={statusLoading} />
          <IconButton icon={Trash2} label="Clear conversation" size="sm" disabled={!messages.length} onClick={clear} />
          <IconButton icon={Settings} label="AI settings" size="sm" onClick={() => openSettings(true)} />
        </>
      }
    >
      <div className="flex h-full flex-col">
        {status && !status.ready && (
          <div className="flex items-start gap-2 border-b border-warn/30 bg-warn/5 px-3 py-2 text-[12px] text-warn" data-testid="ai-not-ready">
            <CircleAlert size={14} className="mt-0.5 shrink-0" />
            <span className="flex-1">{status.detail}</span>
            <button type="button" className="shrink-0 underline underline-offset-2" onClick={() => openSettings(true)}>
              Configure
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-1 border-b border-line px-2 py-2">
          {MODES.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={!!active}
              onClick={() => (id === 'ask' ? inputRef.current?.focus() : void ask(id))}
              title={MODE_NEEDS_TRACE[id] && !hasFreshTrace ? `${MODE_LABELS[id]}: works best after Debug (F6)` : MODE_LABELS[id]}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-1.5 text-[11px] text-fg-muted transition-colors hover:border-ai/40 hover:text-ai disabled:opacity-40"
              data-testid={`mode-${id}`}
            >
              <Icon size={12} />
              {MODE_LABELS[id]}
              {MODE_NEEDS_TRACE[id] && !hasFreshTrace && <span className="h-1 w-1 rounded-full bg-warn" />}
            </button>
          ))}
        </div>

        <div ref={scroller} className="min-h-0 flex-1 overflow-auto px-3 py-3" data-testid="tutor-messages">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <Bot size={28} className="text-ai/60" />
              <p className="text-[13px] font-medium">Your Python tutor</p>
              <p className="max-w-xs text-[12px] leading-relaxed text-fg-muted">
                Choose a mode above or ask a question. Run <b className="text-accent">Debug</b> first and the tutor can explain what really happened, step
                by step. {selection.trim() ? 'Your current selection will be included.' : 'Select code in the editor to focus on part of it.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {messages.map((m) => (
                <MessageView key={m.id} message={m} />
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-line p-2">
          <div className="flex items-end gap-2 rounded-md border border-line bg-panel-2 p-1.5 focus-within:border-ai/50">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              rows={2}
              placeholder="Ask about your code… (Enter to send, Shift+Enter for a new line)"
              className="max-h-32 min-h-9 flex-1 resize-none bg-transparent px-1 text-[12.5px] text-fg outline-none placeholder:text-fg-subtle"
              aria-label="Ask the tutor"
              data-testid="tutor-input"
            />
            {active ? (
              <IconButton icon={Square} label="Stop generating" tone="danger" onClick={cancel} />
            ) : (
              <IconButton icon={Send} label="Send" tone="ai" disabled={!text.trim()} onClick={send} />
            )}
          </div>
          <p className="mt-1 px-1 text-[10.5px] text-fg-subtle">
            {status?.local === false
              ? 'Cloud provider: your code and question are sent to the provider only when you press a button or send a message.'
              : 'Local provider: nothing leaves this computer.'}
          </p>
        </div>
      </div>

      {pendingCloud && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-labelledby="cloud-consent-title">
          <div className="w-[440px] rounded-lg border border-line bg-panel-2 p-5 shadow-2xl">
            <div className="flex items-center gap-2">
              <ShieldAlert size={18} className="text-warn" />
              <h3 id="cloud-consent-title" className="text-[14px] font-semibold">
                Send code to a cloud AI provider?
              </h3>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-fg-muted">
              To answer, PyVisual will send your current code, your question and the relevant execution details (variable values, output, errors) to{' '}
              <b className="text-fg">{status?.detail ?? 'the configured provider'}</b>. That provider's privacy policy applies. Nothing is sent
              automatically. You will be asked once per session.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => confirmCloud(false)} className="h-8 rounded-md border border-line px-3 text-[12px] hover:bg-panel-3">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => confirmCloud(true)}
                className="h-8 rounded-md bg-ai px-3 text-[12px] font-semibold text-zinc-950 hover:opacity-90"
                data-testid="cloud-consent-allow"
              >
                Send for this session
              </button>
            </div>
          </div>
        </div>
      )}
    </PanelFrame>
  )
}

function ProviderBadge({ loading }: { loading: boolean }): React.JSX.Element {
  const status = useTutorStore((s) => s.status)
  if (loading && !status) {
    return (
      <Badge>
        <Loader2 size={11} className="animate-spin" />
      </Badge>
    )
  }
  if (!status) return <Badge tone="danger">AI unavailable</Badge>
  return (
    <span data-testid="ai-provider-badge">
      <Badge tone={status.local ? 'accent' : 'warn'} title={status.detail}>
        {status.local ? <Laptop size={11} /> : <Cloud size={11} />}
        {status.local ? 'Local' : 'Cloud'}
        {status.model && <span className="max-w-28 truncate text-fg-muted">· {status.model}</span>}
      </Badge>
    </span>
  )
}

function MessageView({ message }: { message: TutorMessage }): React.JSX.Element {
  if (message.role === 'user') {
    return (
      <div className="ml-6 flex flex-col items-end gap-0.5">
        <div className="rounded-lg rounded-br-sm bg-panel-3 px-3 py-1.5 text-[12.5px] whitespace-pre-wrap text-fg" data-selectable>
          {message.content}
        </div>
        {message.contextNote && <span className="text-[10.5px] text-fg-subtle">sent: {message.contextNote}</span>}
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-ai/10">
        <Bot size={13} className="text-ai" />
      </div>
      <div className={cx('min-w-0 flex-1', message.status === 'error' && 'text-danger')}>
        <div className="mb-0.5 flex items-center gap-2 text-[10.5px] text-fg-subtle">
          <span className="text-ai">{MODE_LABELS[message.mode]}</span>
          {message.provider && <span>· {message.local ? 'local' : 'cloud'}</span>}
        </div>
        {message.content ? (
          <div className="markdown" data-testid="tutor-answer">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => (
                  <a
                    href={href}
                    onClick={(e) => {
                      e.preventDefault()
                      if (href) void window.pyvisual.app.openExternal(href)
                    }}
                  >
                    {children}
                  </a>
                )
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        ) : message.status === 'streaming' ? (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-fg-muted">
            <Loader2 size={12} className="animate-spin" /> Thinking…
          </span>
        ) : null}
        {message.status === 'cancelled' && <p className="text-[11px] text-fg-subtle">(stopped)</p>}
      </div>
    </div>
  )
}
