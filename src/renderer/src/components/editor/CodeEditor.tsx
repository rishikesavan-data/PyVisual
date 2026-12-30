import { useEffect, useRef } from 'react'
import Editor, { type OnMount } from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor/editor/editor.api'
import { useEditorStore } from '../../store/editorStore'
import { useExecutionStore } from '../../store/executionStore'
import { useSettingsStore } from '../../store/settingsStore'
import { monaco as monacoInstance } from './monacoSetup'

type CodeEditorInstance = Monaco.editor.IStandaloneCodeEditor

export function CodeEditor(): React.JSX.Element {
  const editorRef = useRef<CodeEditorInstance | null>(null)
  const decorations = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null)
  const bpDecorations = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null)
  const hoverDecoration = useRef<Monaco.editor.IEditorDecorationsCollection | null>(null)

  const replaceToken = useEditorStore((s) => s.replaceToken)
  const breakpoints = useEditorStore((s) => s.breakpoints)
  const diagnostics = useEditorStore((s) => s.diagnostics)
  const revealLine = useEditorStore((s) => s.revealLine)
  const code = useEditorStore((s) => s.code)
  const editorSettings = useSettingsStore((s) => s.settings.editor)

  const trace = useExecutionStore((s) => s.trace)
  const traceVersion = useExecutionStore((s) => s.traceVersion)
  const current = useExecutionStore((s) => s.current)
  const tracedCode = useExecutionStore((s) => s.tracedCode)
  const error = useExecutionStore((s) => s.error)

  const onMount: OnMount = (editor) => {
    editorRef.current = editor
    decorations.current = editor.createDecorationsCollection()
    bpDecorations.current = editor.createDecorationsCollection()
    hoverDecoration.current = editor.createDecorationsCollection()
    const { MouseTargetType } = monacoInstance.editor

    editor.onMouseDown((e) => {
      const t = e.target.type
      if ((t === MouseTargetType.GUTTER_GLYPH_MARGIN || t === MouseTargetType.GUTTER_LINE_DECORATIONS) && e.target.position) {
        useEditorStore.getState().toggleBreakpoint(e.target.position.lineNumber)
      }
    })
    editor.onMouseMove((e) => {
      const t = e.target.type
      const line = e.target.position?.lineNumber
      if ((t === MouseTargetType.GUTTER_GLYPH_MARGIN || t === MouseTargetType.GUTTER_LINE_DECORATIONS) && line) {
        if (!useEditorStore.getState().breakpoints.has(line)) {
          hoverDecoration.current?.set([
            { range: new monacoInstance.Range(line, 1, line, 1), options: { glyphMarginClassName: 'pv-breakpoint-hover' } }
          ])
          return
        }
      }
      hoverDecoration.current?.clear()
    })
    editor.onMouseLeave(() => hoverDecoration.current?.clear())
    editor.onDidChangeCursorSelection((e) => {
      const model = editor.getModel()
      if (!model) return
      useEditorStore.getState().setSelection(model.getValueInRange(e.selection), e.selection.positionLineNumber)
    })
    // F9 toggles a breakpoint on the cursor line (Monaco would otherwise swallow it).
    editor.addCommand(monacoInstance.KeyCode.F9, () => {
      const line = editor.getPosition()?.lineNumber
      if (line) useEditorStore.getState().toggleBreakpoint(line)
    })
    editor.focus()
  }

  // Programmatic replacement (examples, session reset).
  useEffect(() => {
    const editor = editorRef.current
    if (!editor || replaceToken === 0) return
    const value = useEditorStore.getState().code
    if (editor.getValue() !== value) editor.setValue(value)
  }, [replaceToken])

  // Execution line highlighting.
  useEffect(() => {
    const editor = editorRef.current
    const collection = decorations.current
    if (!editor || !collection) return
    const list: Monaco.editor.IModelDeltaDecoration[] = []
    const step = trace.steps[current]
    const stale = tracedCode !== null && tracedCode !== code
    if (step && !stale && step.line > 0) {
      const prev = trace.steps[current - 1]
      if (prev && prev.line !== step.line && prev.line > 0) {
        list.push({
          range: new monacoInstance.Range(prev.line, 1, prev.line, 1),
          options: { isWholeLine: true, className: 'pv-prev-line' }
        })
      }
      const isError = step.ev === 'exception'
      list.push({
        range: new monacoInstance.Range(step.line, 1, step.line, 1),
        options: {
          isWholeLine: true,
          className: isError ? 'pv-error-line' : 'pv-current-line',
          glyphMarginClassName: 'pv-current-glyph',
          stickiness: monacoInstance.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
        }
      })
      editor.revealLineInCenterIfOutsideViewport(step.line, monacoInstance.editor.ScrollType.Smooth)
    } else if (error?.line && !stale) {
      list.push({
        range: new monacoInstance.Range(error.line, 1, error.line, 1),
        options: { isWholeLine: true, className: 'pv-error-line' }
      })
    }
    collection.set(list)
  }, [trace, traceVersion, current, tracedCode, code, error])

  // Breakpoint glyphs.
  useEffect(() => {
    bpDecorations.current?.set(
      [...breakpoints].map((line) => ({
        range: new monacoInstance.Range(line, 1, line, 1),
        options: { glyphMarginClassName: 'pv-breakpoint-glyph', glyphMarginHoverMessage: { value: 'Breakpoint' } }
      }))
    )
  }, [breakpoints])

  // Syntax / runtime error markers.
  useEffect(() => {
    const model = editorRef.current?.getModel()
    if (!model) return
    const lineCount = model.getLineCount()
    monacoInstance.editor.setModelMarkers(
      model,
      'pyvisual',
      diagnostics
        .filter((d) => d.line >= 1 && d.line <= lineCount)
        .map((d) => {
          const endLine = Math.min(lineCount, d.endLine ?? d.line)
          return {
            severity: monacoInstance.MarkerSeverity.Error,
            message: d.message,
            startLineNumber: d.line,
            startColumn: d.col ?? 1,
            endLineNumber: endLine,
            endColumn: d.endCol && d.endCol > (d.col ?? 0) ? d.endCol : model.getLineMaxColumn(endLine)
          }
        })
    )
  }, [diagnostics])

  useEffect(() => {
    if (revealLine && editorRef.current) {
      editorRef.current.revealLineInCenter(revealLine)
      editorRef.current.setPosition({ lineNumber: revealLine, column: 1 })
      editorRef.current.focus()
    }
  }, [revealLine])

  // Live syntax check (debounced, local interpreter, compile-only).
  useEffect(() => {
    if (!editorSettings.liveSyntaxCheck) {
      useEditorStore.getState().setDiagnostics('syntax', [])
      return
    }
    const handle = setTimeout(async () => {
      try {
        const res = await window.pyvisual.exec.check(code)
        if (useEditorStore.getState().code !== code || res.unavailable) return
        useEditorStore.getState().setDiagnostics(
          'syntax',
          res.ok || !res.error?.line
            ? []
            : [
                {
                  line: res.error.line,
                  col: res.error.col,
                  endLine: res.error.endLine,
                  endCol: res.error.endCol,
                  message: res.error.msg,
                  source: 'syntax'
                }
              ]
        )
      } catch {
        /* checker unavailable */
      }
    }, 700)
    return () => clearTimeout(handle)
  }, [code, editorSettings.liveSyntaxCheck])

  return (
    <div className="h-full w-full" data-testid="code-editor">
      <Editor
        defaultLanguage="python"
        defaultValue={useEditorStore.getState().code}
        theme="pyvisual-dark"
        onMount={onMount}
        onChange={(v) => useEditorStore.getState().setCode(v ?? '')}
        loading={<div className="p-4 text-fg-muted">Loading editor…</div>}
        options={{
          fontSize: editorSettings.fontSize,
          fontFamily: "'Cascadia Code', 'Cascadia Mono', Consolas, monospace",
          fontLigatures: true,
          wordWrap: editorSettings.wordWrap ? 'on' : 'off',
          minimap: { enabled: editorSettings.minimap },
          glyphMargin: true,
          lineNumbers: 'on',
          folding: true,
          showFoldingControls: 'mouseover',
          automaticLayout: true,
          scrollBeyondLastLine: false,
          renderLineHighlight: 'line',
          tabSize: 4,
          insertSpaces: true,
          detectIndentation: false,
          autoIndent: 'full',
          matchBrackets: 'always',
          bracketPairColorization: { enabled: true },
          guides: { indentation: true, bracketPairs: false },
          multiCursorModifier: 'alt',
          quickSuggestions: { other: true, comments: false, strings: false },
          suggestOnTriggerCharacters: true,
          tabCompletion: 'on',
          smoothScrolling: true,
          cursorBlinking: 'smooth',
          padding: { top: 8 },
          fixedOverflowWidgets: true,
          'semanticHighlighting.enabled': false
        }}
      />
    </div>
  )
}
