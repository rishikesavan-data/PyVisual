import { create } from 'zustand'
import type { RuntimeState } from '@shared/ipc'
import { DEFAULT_SETTINGS, type DeepPartial, type Settings } from '@shared/settings'

interface SettingsState {
  settings: Settings
  loaded: boolean
  runtime: RuntimeState | null
  runtimeLoading: boolean
  load(): Promise<void>
  update(patch: DeepPartial<Settings>): Promise<void>
  refreshRuntime(rescan?: boolean): Promise<void>
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  runtime: null,
  runtimeLoading: false,
  load: async () => {
    const settings = await window.pyvisual.settings.get()
    set({ settings, loaded: true })
    void get().refreshRuntime(false)
  },
  update: async (patch) => {
    const settings = await window.pyvisual.settings.update(patch)
    set({ settings })
    if (patch.runtime) void get().refreshRuntime(false)
  },
  refreshRuntime: async (rescan = false) => {
    set({ runtimeLoading: true })
    try {
      const runtime = rescan ? await window.pyvisual.runtime.refresh() : await window.pyvisual.runtime.list()
      set({ runtime })
    } finally {
      set({ runtimeLoading: false })
    }
  }
}))
