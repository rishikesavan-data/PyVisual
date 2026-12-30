/**
 * Editor state. Source code lives ONLY in memory: this store is intentionally
 * not persisted (no localStorage / IndexedDB / files) and is gone when the app closes.
 */
import { create } from 'zustand'
import { DEFAULT_PROGRAM } from '../utils/examples'

export interface EditorDiagnostic {
  line: number
  col?: number | null
  endLine?: number | null
  endCol?: number | null
  message: string
  source: 'syntax' | 'runtime'
}

interface EditorState {
  code: string
  selection: string
  cursorLine: number
  breakpoints: Set<number>
  diagnostics: EditorDiagnostic[]
  /** Monotonic counter bumped when code is replaced programmatically (examples, reset). */
  replaceToken: number
  revealLine: number | null
  setCode(code: string): void
  replaceCode(code: string): void
  setSelection(selection: string, cursorLine: number): void
  toggleBreakpoint(line: number): void
  clearBreakpoints(): void
  setDiagnostics(source: EditorDiagnostic['source'], list: EditorDiagnostic[]): void
  reveal(line: number): void
}

export const useEditorStore = create<EditorState>((set) => ({
  code: DEFAULT_PROGRAM,
  selection: '',
  cursorLine: 1,
  breakpoints: new Set(),
  diagnostics: [],
  replaceToken: 0,
  revealLine: null,
  setCode: (code) => set({ code }),
  replaceCode: (code) =>
    set((s) => ({ code, replaceToken: s.replaceToken + 1, breakpoints: new Set(), diagnostics: [] })),
  setSelection: (selection, cursorLine) => set({ selection, cursorLine }),
  toggleBreakpoint: (line) =>
    set((s) => {
      const next = new Set(s.breakpoints)
      if (next.has(line)) next.delete(line)
      else next.add(line)
      return { breakpoints: next }
    }),
  clearBreakpoints: () => set({ breakpoints: new Set() }),
  setDiagnostics: (source, list) =>
    set((s) => ({ diagnostics: [...s.diagnostics.filter((d) => d.source !== source), ...list] })),
  reveal: (line) => set({ revealLine: line })
}))
