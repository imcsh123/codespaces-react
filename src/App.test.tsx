import { beforeEach, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import '@testing-library/jest-dom'
import App from './App'
import { useMinformStore } from './MinformStore'
import { decodeMessage, mockMessages } from './fixtures'

const store = useMinformStore.getState
const card = (name: string) => within(screen.getByRole('article', { name }))
const first = () => card('주간 회의록')
const second = () => card('개발 작업 메모')
function edit(target: ReturnType<typeof card>) {
  fireEvent.click(target.getByText('수정'))
  return target.getByRole('textbox')
}

function replaceAll(root: HTMLElement, text: string) {
  fireEvent.keyDown(root, { key: 'a', ctrlKey: true })
  fireEvent.paste(root, { clipboardData: { getData: () => text } })
}

function textOf(root: HTMLElement) {
  return Array.from(root.querySelectorAll('[data-row]'), row =>
    Array.from(row.querySelectorAll('[data-node]'), node => node.textContent).join('')).join('\n')
}

beforeEach(() => store().hydrate(mockMessages()))

it('starts in view mode and preserves both edits across rerenders and independent applies', () => {
  const { rerender } = render(<App />)
  const original = store()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.getAllByText('수정')).toHaveLength(3)
  const listener = vi.fn()
  const unsubscribe = useMinformStore.subscribe(listener)
  const a = edit(first())
  replaceAll(a, '오늘  보고\t완료\n \t')
  const b = edit(second())
  replaceAll(b, '개별 초안')
  fireEvent.keyDown(b, { key: 'ArrowLeft', shiftKey: true })
  rerender(<App />)
  expect(listener).not.toHaveBeenCalled()
  fireEvent.click(first().getByText('적용'))
  expect(listener).toHaveBeenCalledTimes(1)
  expect(store().order).toBe(original.order)
  expect(store().items[2]).toBe(original.items[2])
  expect(store().items[1].CodeMessage.data).toEqual([['오늘', '보고', '완료'], []])
  expect(textOf(b)).toBe('개별 초안')
  expect(document.getSelection()?.toString()).toBe('안')
  fireEvent.click(second().getByText('적용'))
  expect(store().items[2].CodeMessage.data).toEqual([['개별', '초안']])
  expect(store().items[1].CodeMessage.data).toEqual([['오늘', '보고', '완료'], []])
  expect(listener).toHaveBeenCalledTimes(2)
  unsubscribe()
  expect(textOf(edit(first()))).toBe('오늘 보고 완료\n')
  expect(first().getByLabelText('실행 취소')).toBeDisabled()
})

it('keeps cancellation and keyboard history local and restores a replaced selection', () => {
  render(<App />)
  const start = store()
  const a = edit(first())
  const old = textOf(a)
  replaceAll(a, '여러\n줄')
  const b = edit(second())
  replaceAll(b, '초안')
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(textOf(a)).toBe(old)
  expect(textOf(b)).toBe('초안')
  fireEvent.keyDown(a, { key: 'Z', shiftKey: true, metaKey: true })
  expect(textOf(a)).toBe('여러\n줄')
  fireEvent.click(first().getByText('취소'))
  expect(second().getByLabelText('실행 취소')).toBeEnabled()
  fireEvent.click(second().getByText('취소'))
  expect(store()).toBe(start)
})

it('commits a composition once and defers apply until the final syllable', () => {
  render(<App />)
  const a = edit(first())
  const old = textOf(a)
  fireEvent.keyDown(a, { key: 'a', ctrlKey: true })
  fireEvent.compositionStart(a)
  fireEvent.input(a, { data: 'ㅎ', isComposing: true })
  fireEvent.keyDown(a, { key: 'Enter', isComposing: true })
  expect(first().getByLabelText('실행 취소')).toBeDisabled()
  fireEvent.compositionEnd(a, { data: '한' })
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(textOf(a)).toBe(old)
  fireEvent.keyDown(a, { key: 'y', ctrlKey: true })
  expect(textOf(a)).toBe('한')
  fireEvent.compositionStart(a)
  fireEvent.click(first().getByText('적용'))
  expect(a).toBeInTheDocument()
  fireEvent.compositionEnd(a, { data: '글' })
  expect(store().items[1].CodeMessage.data).toEqual([['한글']])
})

it('routes a custom delete button through local history and applies just its message', () => {
  render(<App />)
  const a = edit(first())
  const original = store()
  const remove = () => fireEvent.click(first().getByLabelText('#디자인 삭제'))
  remove()
  expect(textOf(a)).not.toContain('#디자인')
  expect(store()).toBe(original)
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(textOf(a)).toContain('#디자인')
  remove()
  fireEvent.click(first().getByText('적용'))
  expect(store().items[1].CodeMessage.data.flat()).not.toContain('#디자인')
  expect(store().items[2]).toBe(original.items[2])
})

it('keeps a conflicted draft without overwriting a newer message', () => {
  render(<App />)
  const a = edit(first())
  replaceAll(a, '저장 전 초안')
  act(() => { store().applyMessage(1, [['외부']], store().items[1].CodeMessage) })
  fireEvent.click(first().getByText('적용'))
  expect(first().getByRole('alert')).toBeInTheDocument()
  expect(textOf(a)).toBe('저장 전 초안')
  expect(store().items[1].CodeMessage.data).toEqual([['외부']])
})

it('converts versioned legacy data and round-trips irregular rows via JSON', () => {
  expect(decodeMessage({ version: 1, id: 12, data: ['가', '나'] }))
    .toEqual({ id: 12, data: [['가', '나']] })
  expect(decodeMessage({ version: 1, id: 13, data: [] }).data).toEqual([[]])
  const message = { version: 2, id: 14, data: [[], ['가'], ['나', '다'], []] }
  expect(decodeMessage(JSON.parse(JSON.stringify(message))).data).toEqual(message.data)
})

it('confirms the previous word and inserts a tab in one undoable step', () => {
  render(<App />)
  const a = edit(first())
  const old = '#테스트2'
  replaceAll(a, old)
  expect(first().queryByText('#테스트2', { selector: '.mark' })).toBeNull()
  fireEvent.keyDown(a, { key: 'Tab' })
  expect(textOf(a)).toBe(old + '\t')
  expect(first().getByText('#테스트2')).toHaveClass('mark', 'special')
  fireEvent.keyDown(a, { key: 'Escape' })
  expect(first().getByLabelText('실행 취소')).toHaveFocus()
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(a).toHaveFocus()
  expect(textOf(a)).toBe(old)
  expect(first().queryByText('#테스트2', { selector: '.mark' })).toBeNull()
  fireEvent.keyDown(a, { key: 'y', ctrlKey: true })
  expect(textOf(a)).toBe(old + '\t')
  expect(first().getByText('#테스트2')).toHaveClass('mark', 'special')
})
