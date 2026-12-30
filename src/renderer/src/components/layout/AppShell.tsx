import { Fragment, useState } from 'react'
import { Group, Panel, Separator } from 'react-resizable-panels'
import { Code2 } from 'lucide-react'
import { Header } from './Header'
import { ExecutionToolbar } from '../toolbar/ExecutionToolbar'
import { CodeEditor } from '../editor/CodeEditor'
import { VisualizerPanel } from '../visualizer/VisualizerPanel'
import { TutorPanel } from '../tutor/TutorPanel'
import { BottomPanel } from '../console/BottomPanel'
import { SettingsDialog } from '../settings/SettingsDialog'
import { PanelFrame } from '../common/ui'
import { useLayoutStore } from '../../store/layoutStore'
import { useSettingsStore } from '../../store/settingsStore'
import { usePlayback, PLAYBACK_SPEEDS } from '../../hooks/usePlayback'

function HSeparator(): React.JSX.Element {
  return <Separator className="pv-separator w-[3px]" />
}

function VSeparator(): React.JSX.Element {
  return <Separator className="pv-separator h-[3px]" />
}

export function AppShell(): React.JSX.Element {
  const visible = useLayoutStore((s) => s.visible)
  const fontSize = useSettingsStore((s) => s.settings.editor.fontSize)
  const [speed, setSpeed] = useState(PLAYBACK_SPEEDS[1].ms)
  usePlayback(speed)

  const main = [
    visible.editor && {
      id: 'editor',
      size: '38%',
      min: '18%',
      node: (
        <PanelFrame title="Editor" icon={Code2} testId="editor-panel" actions={<span className="text-[11px] text-fg-subtle">main.py · {fontSize}px · not saved</span>}>
          <CodeEditor />
        </PanelFrame>
      )
    },
    visible.visualizer && { id: 'visualizer', size: '37%', min: '20%', node: <VisualizerPanel /> },
    visible.tutor && { id: 'tutor', size: '25%', min: '16%', node: <TutorPanel /> }
  ].filter(Boolean) as { id: string; size: string; min: string; node: React.ReactNode }[]

  const layoutKey = main.map((p) => p.id).join('-')

  return (
    <div className="flex h-full flex-col">
      <Header />
      <ExecutionToolbar speed={speed} onSpeed={setSpeed} />
      <div className="min-h-0 flex-1">
        <Group orientation="vertical" id={`vertical-${visible.bottom}`}>
          <Panel id="workspace" defaultSize={visible.bottom ? '72%' : '100%'} minSize="30%">
            <Group orientation="horizontal" id={`main-${layoutKey}`} key={layoutKey}>
              {main.map((p, i) => (
                <Fragment key={p.id}>
                  {i > 0 && <HSeparator />}
                  <Panel id={p.id} defaultSize={p.size} minSize={p.min}>
                    {p.node}
                  </Panel>
                </Fragment>
              ))}
            </Group>
          </Panel>
          {visible.bottom && (
            <>
              <VSeparator />
              <Panel id="bottom" defaultSize="28%" minSize="10%" maxSize="70%">
                <BottomPanel />
              </Panel>
            </>
          )}
        </Group>
      </div>
      <SettingsDialog />
    </div>
  )
}
