import { TriangleAlert, Bot, ShieldAlert } from 'lucide-react'
import type { ErrorMessage } from '@shared/protocol'
import { useEditorStore } from '../../store/editorStore'
import { useTutorStore } from '../../store/tutorStore'
import { useLayoutStore } from '../../store/layoutStore'

export function ErrorView({ error, compact = false }: { error: ErrorMessage; compact?: boolean }): React.JSX.Element {
  const reveal = useEditorStore((s) => s.reveal)
  const ask = useTutorStore((s) => s.ask)
  const busy = useTutorStore((s) => !!s.activeRequest)
  const showPanel = useLayoutStore((s) => s.showPanel)
  return (
    <div className="m-3 rounded-md border border-danger/40 bg-danger/5 p-3" data-testid="error-view" role="alert">
      <div className="flex items-start gap-2">
        {error.sandbox ? <ShieldAlert size={16} className="mt-0.5 text-danger" /> : <TriangleAlert size={16} className="mt-0.5 text-danger" />}
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[13px] font-semibold text-danger" data-selectable>
            {error.type}
            {error.msg ? `: ${error.msg}` : ''}
          </p>
          {error.line ? (
            <button type="button" className="mt-0.5 text-[12px] text-fg-muted underline-offset-2 hover:underline" onClick={() => reveal(error.line!)}>
              {error.kind === 'syntax' ? 'Syntax error' : 'Raised'} at line {error.line}
            </button>
          ) : null}
          {error.sandbox && (
            <p className="mt-1 text-[12px] text-fg-muted">PyVisual's sandbox blocked this operation (processes, network and files outside the session folder are not allowed).</p>
          )}
          {error.kind === 'syntax' && error.text && (
            <pre className="mt-2 overflow-x-auto rounded bg-panel-2 px-2 py-1 font-mono text-[12px]">
              {error.text}
              {error.col ? '\n' + ' '.repeat(Math.max(0, error.col - 1)) + '^' : ''}
            </pre>
          )}
          {!compact && error.traceback.length > 0 && (
            <div className="mt-2">
              <p className="text-[11px] font-semibold tracking-wider text-fg-subtle uppercase">Traceback (most recent call last)</p>
              <ol className="mt-1 flex flex-col gap-0.5">
                {error.traceback.map((f, i) => (
                  <li key={i}>
                    <button type="button" onClick={() => reveal(f.line)} className="w-full rounded px-1.5 py-0.5 text-left font-mono text-[12px] hover:bg-panel-3">
                      <span className="text-fg-muted">line {f.line}, in {f.fn}:</span> <span className="text-fg">{f.text}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            showPanel('tutor')
            void ask('find-errors', `Explain this ${error.type} and how to fix it.`)
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-ai/40 px-2 py-1 text-[12px] text-ai hover:bg-ai/10 disabled:opacity-40"
        >
          <Bot size={13} /> Explain error
        </button>
      </div>
    </div>
  )
}
