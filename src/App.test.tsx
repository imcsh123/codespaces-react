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
  return target.getByRole('textbox') as HTMLTextAreaElement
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
  fireEvent.input(a, { target: { value: '오늘  보고\t완료\n \t' } })
  const b = edit(second())
  fireEvent.input(b, { target: { value: '개별 초안' } })
  b.setSelectionRange(1, 3)
  fireEvent.select(b)
  rerender(<App />)
  expect(listener).not.toHaveBeenCalled()
  fireEvent.click(first().getByText('적용'))
  expect(listener).toHaveBeenCalledTimes(1)
  expect(store().order).toBe(original.order)
  expect(store().items[2]).toBe(original.items[2])
  expect(store().items[1].CodeMessage.data).toEqual([['오늘', '보고', '완료'], []])
  expect(b).toHaveValue('개별 초안')
  expect([b.selectionStart, b.selectionEnd]).toEqual([1, 3])
  fireEvent.click(second().getByText('적용'))
  expect(store().items[2].CodeMessage.data).toEqual([['개별', '초안']])
  expect(store().items[1].CodeMessage.data).toEqual([['오늘', '보고', '완료'], []])
  expect(listener).toHaveBeenCalledTimes(2)
  unsubscribe()
  expect(edit(first())).toHaveValue('오늘 보고 완료\n')
  expect(first().getByLabelText('실행 취소')).toBeDisabled()
})

it('keeps cancellation and keyboard history local and restores a replaced selection', () => {
  render(<App />)
  const start = store()
  const a = edit(first())
  const old = a.value
  a.setSelectionRange(0, 2, 'backward')
  fireEvent.select(a)
  fireEvent.input(a, { target: { value: '여러\n줄' + old.slice(2) }, inputType: 'insertFromPaste' })
  const b = edit(second())
  fireEvent.input(b, { target: { value: '초안' } })
  fireEvent.keyDown(a, { key: 'z', ctrlKey: true })
  expect(a).toHaveValue(old)
  expect([a.selectionStart, a.selectionEnd, a.selectionDirection]).toEqual([0, 2, 'backward'])
  expect(b).toHaveValue('초안')
  fireEvent.keyDown(a, { key: 'Z', shiftKey: true, metaKey: true })
  expect(a.value).toMatch(/^여러\n줄/)
  fireEvent.click(first().getByText('취소'))
  expect(second().getByLabelText('실행 취소')).toBeEnabled()
  fireEvent.click(second().getByText('취소'))
  expect(store()).toBe(start)
})

it('commits a composition once and defers apply until the final syllable', () => {
  render(<App />)
  const a = edit(first())
  const old = a.value
  fireEvent.compositionStart(a)
  fireEvent.input(a, { target: { value: 'ㅎ' } })
  fireEvent.keyDown(a, { key: 'Enter', isComposing: true })
  fireEvent.input(a, { target: { value: '한' } })
  expect(first().getByLabelText('실행 취소')).toBeDisabled()
  fireEvent.compositionEnd(a, { data: '한' })
  fireEvent.input(a, { target: { value: '한' } })
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(a).toHaveValue(old)
  fireEvent.keyDown(a, { key: 'y', ctrlKey: true })
  expect(a).toHaveValue('한')
  fireEvent.compositionStart(a)
  fireEvent.input(a, { target: { value: '한ㄱ' } })
  fireEvent.click(first().getByText('적용'))
  expect(a).toBeInTheDocument()
  fireEvent.input(a, { target: { value: '한글' } })
  fireEvent.compositionEnd(a, { data: '글' })
  expect(store().items[1].CodeMessage.data).toEqual([['한글']])
})

it('keeps a conflicted draft without overwriting a newer message', () => {
  render(<App />)
  const a = edit(first())
  fireEvent.input(a, { target: { value: '저장 전 초안' } })
  act(() => { store().applyMessage(1, [['외부']], store().items[1].CodeMessage) })
  fireEvent.click(first().getByText('적용'))
  expect(first().getByRole('alert')).toBeInTheDocument()
  expect(a).toHaveValue('저장 전 초안')
  expect(store().items[1].CodeMessage.data).toEqual([['외부']])
})

it('converts versioned legacy data and round-trips irregular rows via JSON', () => {
  expect(decodeMessage({ version: 1, id: 12, data: ['가', '나'] }))
    .toEqual({ id: 12, data: [['가', '나']] })
  expect(decodeMessage({ version: 1, id: 13, data: [] }).data).toEqual([[]])
  const message = { version: 2, id: 14, data: [[], ['가'], ['나', '다'], []] }
  expect(decodeMessage(JSON.parse(JSON.stringify(message))).data).toEqual(message.data)
})

it('inserts a tab and lets the keyboard move to the editor controls', () => {
  render(<App />)
  const a = edit(first())
  const old = a.value
  fireEvent.keyDown(a, { key: 'Tab' })
  expect(a).toHaveValue(old + '\t')
  fireEvent.keyDown(a, { key: 'Escape' })
  expect(first().getByLabelText('실행 취소')).toHaveFocus()
  fireEvent.click(first().getByLabelText('실행 취소'))
  expect(a).toHaveFocus()
  expect(a).toHaveValue(old)
})
