import type { ReactNode, ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon
  label: string
  shortcut?: string
  tone?: 'default' | 'accent' | 'danger' | 'ai'
  active?: boolean
  size?: 'sm' | 'md'
  showLabel?: boolean
}

export function IconButton({
  icon: Icon,
  label,
  shortcut,
  tone = 'default',
  active,
  size = 'md',
  showLabel,
  className,
  ...rest
}: IconButtonProps): React.JSX.Element {
  const tones = {
    default: 'text-fg-muted hover:text-fg hover:bg-panel-3',
    accent: 'text-accent hover:bg-accent/10',
    danger: 'text-danger hover:bg-danger/10',
    ai: 'text-ai hover:bg-ai/10'
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md transition-colors disabled:pointer-events-none disabled:opacity-35',
        size === 'sm' ? 'h-6 px-1.5' : 'h-7 px-2',
        tones[tone],
        active && 'bg-panel-3 text-fg',
        className
      )}
      {...rest}
    >
      <Icon size={size === 'sm' ? 14 : 15} strokeWidth={2} aria-hidden />
      {showLabel && <span className="text-[12px] font-medium">{label}</span>}
    </button>
  )
}

export function PanelFrame({
  title,
  icon: Icon,
  actions,
  children,
  accent,
  testId
}: {
  title: ReactNode
  icon: LucideIcon
  actions?: ReactNode
  children: ReactNode
  accent?: 'ai' | 'accent'
  testId?: string
}): React.JSX.Element {
  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col bg-panel" data-testid={testId}>
      <header className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <Icon size={14} className={accent === 'ai' ? 'text-ai' : 'text-accent'} aria-hidden />
        <h2 className="text-[12px] font-semibold tracking-wide text-fg uppercase">{title}</h2>
        <div className="ml-auto flex items-center gap-0.5">{actions}</div>
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  )
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  size = 'md'
}: {
  tabs: { id: T; label: string; icon?: LucideIcon; badge?: ReactNode }[]
  value: T
  onChange(id: T): void
  size?: 'sm' | 'md'
}): React.JSX.Element {
  return (
    <div role="tablist" className="flex items-center gap-0.5">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'inline-flex items-center gap-1.5 rounded-md px-2 font-medium transition-colors',
            size === 'sm' ? 'h-6 text-[11px]' : 'h-7 text-[12px]',
            value === t.id ? 'bg-panel-3 text-fg' : 'text-fg-muted hover:text-fg'
          )}
        >
          {t.icon && <t.icon size={13} aria-hidden />}
          {t.label}
          {t.badge}
        </button>
      ))}
    </div>
  )
}

export function Badge({
  children,
  tone = 'default',
  title
}: {
  children: ReactNode
  tone?: 'default' | 'accent' | 'danger' | 'warn' | 'ai' | 'info'
  title?: string
}): React.JSX.Element {
  const tones = {
    default: 'border-line text-fg-muted',
    accent: 'border-accent/30 text-accent bg-accent/5',
    danger: 'border-danger/30 text-danger bg-danger/5',
    warn: 'border-warn/30 text-warn bg-warn/5',
    ai: 'border-ai/30 text-ai bg-ai/5',
    info: 'border-info/30 text-info bg-info/5'
  }
  return (
    <span title={title} className={cx('inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[11px] font-medium whitespace-nowrap', tones[tone])}>
      {children}
    </span>
  )
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }): React.JSX.Element {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <Icon size={28} className="text-fg-subtle" aria-hidden />
      <p className="text-[13px] font-medium text-fg">{title}</p>
      {children && <div className="max-w-sm text-[12px] leading-relaxed text-fg-muted">{children}</div>}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }): React.JSX.Element {
  return <kbd className="rounded border border-line bg-panel-2 px-1 font-mono text-[10px] text-fg-muted">{children}</kbd>
}
