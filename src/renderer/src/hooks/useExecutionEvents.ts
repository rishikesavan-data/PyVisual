import { useEffect } from 'react'
import { useExecutionStore } from '../store/executionStore'
import { useTutorStore } from '../store/tutorStore'

/** Subscribes the stores to main-process event streams for the lifetime of the app. */
export function useExecutionEvents(): void {
  useEffect(() => {
    const offExec = window.pyvisual.exec.onEvents((batch) => useExecutionStore.getState().ingest(batch))
    const offAi = window.pyvisual.ai.onChunk((chunk) => useTutorStore.getState().onChunk(chunk))
    return () => {
      offExec()
      offAi()
    }
  }, [])
}
