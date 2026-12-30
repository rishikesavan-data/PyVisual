/**
 * Loads Monaco from the local bundle (no CDN) so the editor works offline,
 * with only the editor features and the Python language PyVisual needs.
 */
import * as monaco from 'monaco-editor/editor/editor.api'
import 'monaco-editor/features/register.all'
import 'monaco-editor/languages/definitions/python/register'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { loader } from '@monaco-editor/react'
import { registerPythonIntelliSense } from './pythonLanguage'

declare global {
  interface Window {
    MonacoEnvironment?: { getWorker(workerId: string, label: string): Worker }
  }
}

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker()
}

monaco.editor.defineTheme('pyvisual-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '71717a', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'c4b5fd' },
    { token: 'string', foreground: '86efac' },
    { token: 'number', foreground: 'fcd34d' },
    { token: 'type.identifier', foreground: '93c5fd' }
  ],
  colors: {
    'editor.background': '#111113',
    'editor.foreground': '#e4e4e7',
    'editorLineNumber.foreground': '#52525b',
    'editorLineNumber.activeForeground': '#a1a1aa',
    'editor.lineHighlightBackground': '#18181b',
    'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#86efac33',
    'editorCursor.foreground': '#86efac',
    'editorIndentGuide.background1': '#27272a',
    'editorIndentGuide.activeBackground1': '#3f3f46',
    'editorGutter.background': '#111113',
    'editorWidget.background': '#18181b',
    'editorWidget.border': '#27272a',
    'editorSuggestWidget.background': '#18181b',
    'editorSuggestWidget.border': '#27272a',
    'editorSuggestWidget.selectedBackground': '#27272a',
    'editorBracketMatch.background': '#86efac22',
    'editorBracketMatch.border': '#86efac66',
    'scrollbarSlider.background': '#3f3f4666',
    'scrollbarSlider.hoverBackground': '#52525b88',
    'minimap.background': '#111113'
  }
})

registerPythonIntelliSense(monaco)
loader.config({ monaco })

export { monaco }
