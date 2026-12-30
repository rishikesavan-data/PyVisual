import { useEffect } from 'react'
import { useExecutionStore, isLive } from '../store/executionStore'
import { useLayoutStore } from '../store/layoutStore'
import { useSettingsStore } from '../store/settingsStore'

/**
 * Global shortcuts (captured before Monaco so F5/F10/F11 work while typing).
 *  F5 run · F6 debug · Shift+F5 stop · Ctrl+Shift+F5 restart · F8 continue · Shift+F8 reverse continue
 *  F10 step over · F11 step into · Shift+F11 step out · Alt+←/→ step back/forward · Space (outside editor) play/pause
 *  Ctrl+1/2/3 panels · Ctrl+J console · Ctrl+, settings · Ctrl+= / Ctrl+- font size
 */
export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const handler = (e: KeyboardEvent): void => {
      const ex = useExecutionStore.getState()
      const layout = useLayoutStore.getState()
      const hasTrace = ex.trace.length > 0
      const ctrl = e.ctrlKey || e.metaKey
      let handled = true
      if (e.key === 'F5' && ctrl && e.shiftKey) void ex.restart()
      else if (e.key === 'F5' && e.shiftKey) void ex.stop()
      else if (e.key === 'F5' && !ctrl) {
        if (!isLive(ex.status)) void ex.start('run')
      } else if (e.key === 'F6') {
        if (!isLive(ex.status)) void ex.start('trace')
      } else if (e.key === 'F8' && hasTrace) (e.shiftKey ? ex.continueBack : ex.continue)()
      else if (e.key === 'F10' && hasTrace) ex.stepOver()
      else if (e.key === 'F11' && hasTrace) (e.shiftKey ? ex.stepOut : ex.stepInto)()
      else if (e.altKey && e.key === 'ArrowRight' && hasTrace) ex.stepForward()
      else if (e.altKey && e.key === 'ArrowLeft' && hasTrace) ex.stepBackward()
      else if (ctrl && e.key === '1') layout.togglePanel('editor')
      else if (ctrl && e.key === '2') layout.togglePanel('visualizer')
      else if (ctrl && e.key === '3') layout.togglePanel('tutor')
      else if (ctrl && (e.key === 'j' || e.key === 'J')) layout.togglePanel('bottom')
      else if (ctrl && e.key === ',') layout.setSettingsOpen(true)
      else if (ctrl && (e.key === '=' || e.key === '+')) bumpFont(1)
      else if (ctrl && e.key === '-') bumpFont(-1)
      else handled = false
      if (handled) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', handler, true)
    return () => window.removeEventListener('keydown', handler, true)
  }, [])
}

function bumpFont(delta: number): void {
  const { settings, update } = useSettingsStore.getState()
  void update({ editor: { fontSize: Math.min(32, Math.max(9, settings.editor.fontSize + delta)) } })
}
