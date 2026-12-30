import { Bot, Code2, Eye, PanelBottom, Settings, Cpu, CircleAlert, Loader2, Package } from 'lucide-react'
import { useLayoutStore, type PanelId } from '../../store/layoutStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useExecutionStore } from '../../store/executionStore'
import { Badge, IconButton, cx } from '../common/ui'

const PANELS: { id: PanelId; label: string; icon: typeof Code2; shortcut: string }[] = [
  { id: 'editor', label: 'Editor', icon: Code2, shortcut: 'Ctrl+1' },
  { id: 'visualizer', label: 'Visualizer', icon: Eye, shortcut: 'Ctrl+2' },
  { id: 'tutor', label: 'AI Tutor', icon: Bot, shortcut: 'Ctrl+3' },
  { id: 'bottom', label: 'Console', icon: PanelBottom, shortcut: 'Ctrl+J' }
]

export function Header(): React.JSX.Element {
  const visible = useLayoutStore((s) => s.visible)
  const togglePanel = useLayoutStore((s) => s.togglePanel)
  const openSettings = useLayoutStore((s) => s.setSettingsOpen)
  const runtime = useSettingsStore((s) => s.runtime)
  const runtimeLoading = useSettingsStore((s) => s.runtimeLoading)
  const status = useExecutionStore((s) => s.status)

  const active = runtime?.active
  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b border-line bg-app px-3">
      <div className="flex items-center gap-2">
        <Logo />
        <span className="text-[13px] font-semibold tracking-tight">PyVisual</span>
      </div>
      <div className="h-4 w-px bg-line" />
      <span
        className="flex items-center gap-1.5 text-[12px] text-fg-muted"
        title="Your code lives only in memory for this session. Nothing is saved to disk."
        data-testid="session-indicator"
      >
        <span className={cx('h-1.5 w-1.5 rounded-full', status === 'running' || status === 'waiting_input' ? 'bg-accent' : 'bg-fg-subtle')} />
        Session · in memory, not saved
      </span>

      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={() => openSettings(true)}
          className="flex items-center"
          title={active ? `${active.path}\n${active.source}` : runtime?.message}
          data-testid="runtime-status"
        >
          {runtimeLoading && !runtime ? (
            <Badge>
              <Loader2 size={11} className="animate-spin" /> Detecting Python…
            </Badge>
          ) : active ? (
            <Badge tone="accent">
              {active.kind === 'bundled' ? <Package size={11} /> : <Cpu size={11} />}
              Python {active.version} · {active.kind === 'bundled' ? 'bundled' : 'system'}
            </Badge>
          ) : (
            <Badge tone="danger">
              <CircleAlert size={11} /> No Python
            </Badge>
          )}
        </button>
        <div className="h-4 w-px bg-line" />
        <div className="flex items-center" role="group" aria-label="Panel visibility">
          {PANELS.map((p) => (
            <IconButton
              key={p.id}
              icon={p.icon}
              label={`${visible[p.id] ? 'Hide' : 'Show'} ${p.label}`}
              shortcut={p.shortcut}
              active={visible[p.id]}
              onClick={() => togglePanel(p.id)}
              aria-pressed={visible[p.id]}
            />
          ))}
        </div>
        <IconButton icon={Settings} label="Settings" shortcut="Ctrl+," onClick={() => openSettings(true)} data-testid="open-settings" />
      </div>
    </header>
  )
}

function Logo(): React.JSX.Element {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#18181b" stroke="#27272a" />
      <path d="M7 16V8h4.5a2.5 2.5 0 0 1 0 5H7" fill="none" stroke="#86efac" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16.5" cy="15.5" r="1.8" fill="#c4b5fd" />
    </svg>
  )
}
