import { create } from 'zustand'

export type PanelId = 'editor' | 'visualizer' | 'tutor' | 'bottom'
export type VisualizerTab = 'memory' | 'variables' | 'stack' | 'timeline'
export type BottomTab = 'output' | 'errors' | 'info'

interface LayoutState {
  visible: Record<PanelId, boolean>
  visualizerTab: VisualizerTab
  bottomTab: BottomTab
  settingsOpen: boolean
  togglePanel(id: PanelId): void
  showPanel(id: PanelId): void
  setVisualizerTab(tab: VisualizerTab): void
  setBottomTab(tab: BottomTab): void
  setSettingsOpen(open: boolean): void
}

export const useLayoutStore = create<LayoutState>((set) => ({
  visible: { editor: true, visualizer: true, tutor: true, bottom: true },
  visualizerTab: 'memory',
  bottomTab: 'output',
  settingsOpen: false,
  togglePanel: (id) =>
    set((s) => {
      const visible = { ...s.visible, [id]: !s.visible[id] }
      // Keep at least one main panel open.
      if (!visible.editor && !visible.visualizer && !visible.tutor) return s
      return { visible }
    }),
  showPanel: (id) => set((s) => ({ visible: { ...s.visible, [id]: true } })),
  setVisualizerTab: (visualizerTab) => set({ visualizerTab }),
  setBottomTab: (bottomTab) => set({ bottomTab }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen })
}))
