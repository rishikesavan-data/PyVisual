import { useEffect } from 'react'
import { AppShell } from './components/layout/AppShell'
import { useSettingsStore } from './store/settingsStore'
import { useTutorStore } from './store/tutorStore'
import { useExecutionEvents } from './hooks/useExecutionEvents'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'

export default function App(): React.JSX.Element {
  useExecutionEvents()
  useKeyboardShortcuts()
  useEffect(() => {
    void useSettingsStore.getState().load()
    void useTutorStore.getState().refreshStatus()
  }, [])
  return <AppShell />
}
