// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VariableInspector } from '@renderer/components/visualizer/VariableInspector/VariableInspector'
import { CallStack } from '@renderer/components/visualizer/CallStack/CallStack'
import { useExecutionStore } from '@renderer/store/executionStore'
import { loadFixture, stepIndex } from './fixtures'

afterEach(cleanup)

describe('VariableInspector', () => {
  it('renders name, value, type, scope and change status', () => {
    const { trace } = loadFixture('functions')
    const i = stepIndex(trace, (s) => s.ev === 'return' && s.fn === 'add')
    render(<VariableInspector trace={trace} index={i} />)
    expect(screen.getByText('result')).toBeTruthy()
    expect(screen.getAllByText('local · add()').length).toBeGreaterThan(0)
    expect(screen.getAllByText('int').length).toBeGreaterThan(0)
  })
})

describe('CallStack', () => {
  it('lists recursive calls and jumps to a call on click', () => {
    const { trace } = loadFixture('recursion')
    useExecutionStore.setState({ trace, current: trace.length - 1 })
    render(<CallStack trace={trace} index={trace.length - 1} />)
    expect(screen.getByText('recursion')).toBeTruthy()
    const row = screen.getByText('factorial(n=2)')
    fireEvent.click(row)
    const target = useExecutionStore.getState().current
    expect(trace.steps[target].ev).toBe('call')
    expect(trace.steps[target].depth).toBe(4)
  })
})
