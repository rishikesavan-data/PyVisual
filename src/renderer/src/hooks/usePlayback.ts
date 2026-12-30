import { useEffect } from 'react'
import { useExecutionStore } from '../store/executionStore'
import { useEditorStore } from '../store/editorStore'

export const PLAYBACK_SPEEDS = [
  { label: '0.5×', ms: 1200 },
  { label: '1×', ms: 600 },
  { label: '2×', ms: 300 },
  { label: '4×', ms: 120 }
]

/** Auto-advances through captured steps while "playing"; pauses at breakpoints and at the end. */
export function usePlayback(intervalMs: number): void {
  const playing = useExecutionStore((s) => s.playing)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => {
      const s = useExecutionStore.getState()
      const next = s.current + 1
      if (next >= s.trace.length) {
        // keep waiting if the trace is still being captured
        if (s.status !== 'running') s.setPlaying(false)
        return
      }
      s.goTo(next)
      const step = s.trace.steps[next]
      if (step.ev === 'line' && useEditorStore.getState().breakpoints.has(step.line)) s.setPlaying(false)
    }, intervalMs)
    return () => clearInterval(id)
  }, [playing, intervalMs])
}
