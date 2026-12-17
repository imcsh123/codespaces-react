import { PoorTextEditor } from './PoorTextEditor'
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { EditorProvider } from '../store/EditorProvider'
import { EditableRoot } from './EditableRoot'

it('selects, opens just one word, and confirms it on clicking another word', () => {
  render(<EditorProvider data={[[ '하나', '#둘', '셋3' ]]}><EditableRoot /></EditorProvider>)
  const first = screen.getByText('하나')
  const second = screen.getByText('#둘')
  fireEvent.click(second)
  expect(second.parentElement).toHaveClass('word-selected')
  fireEvent.doubleClick(second)
  expect(screen.getByText('#둘')).toHaveAttribute('data-text', 'word')
  expect(screen.getByText('하나')).toBe(first)
  fireEvent.click(first)
  expect(screen.getByText('#둘')).toHaveClass('special')
  expect(screen.getByRole('textbox')).toHaveAttribute('contenteditable', 'true')
})

it('allows custom inner controls without selecting the parent word', () => {
  const click = vi.fn()
  render(<EditorProvider data={[[ '#이벤트' ]]}>
    <EditableRoot wordComponents={{ special: () => <button onClick={click}>동작</button> }} />
  </EditorProvider>)
  const button = screen.getByRole('button')
  fireEvent.click(button)
  expect(click).toHaveBeenCalledOnce()
  expect(button.parentElement).not.toHaveClass('word-selected')
})

function input(root: HTMLElement, data: string) {
  fireEvent(root, new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }))
}

it('moves across atomic word boundaries, deletes a grapheme and replaces a selected word', () => {
  render(<EditorProvider data={[['첫째', '둘째🦊']]}><EditableRoot /></EditorProvider>)
  const root = screen.getByRole('textbox')
  fireEvent.keyDown(root, { key: 'ArrowLeft', shiftKey: true })
  expect(screen.getByText('둘째🦊').parentElement).toHaveClass('word-selected')
  fireEvent.keyDown(root, { key: 'ArrowRight' })
  fireEvent.keyDown(root, { key: 'Backspace' })
  expect(screen.getByText('둘째')).toHaveAttribute('data-text', 'word')
  input(root, '2')
  expect(screen.getByText('둘째2')).toBeInTheDocument()
  fireEvent.click(screen.getByText('첫째'))
  fireEvent.keyDown(root, { key: 'Delete' })
  expect(root).not.toHaveTextContent('첫째')
  expect(screen.getByText('둘째2')).toHaveClass('numeric')
})

it('replaces a backwards selection across paragraphs without including button labels', () => {
  render(<EditorProvider data={[['한', '#두'], ['세', '네']]}>
    <EditableRoot wordComponents={{ special: () => <button>임의의 긴 UI</button> }} />
  </EditorProvider>)
  const root = screen.getByRole('textbox')
  const gaps = root.querySelectorAll('[data-text=separator]')
  document.getSelection()!.setBaseAndExtent(gaps[1].firstChild!, 0, gaps[0].firstChild!, 1)
  input(root, '바꿈')
  expect(root.querySelectorAll('[data-row]')).toHaveLength(1)
  expect(root).toHaveTextContent('한 바꿈 네')
})

it.each([' ', 'Tab', 'Enter'])('confirms the pending word with %j and preserves its ID', key => {
  render(<EditorProvider data={[[]]}><EditableRoot /></EditorProvider>)
  const root = screen.getByRole('textbox')
  input(root, '#보고서2')
  const word = screen.getByText('#보고서2')
  expect(word).toHaveAttribute('data-text', 'word')
  const id = word.dataset.node
  fireEvent.keyDown(root, { key })
  expect(screen.getByText('#보고서2')).toHaveClass('mark', 'special')
  expect(screen.getByText('#보고서2').parentElement?.dataset.node).toBe(id)
  expect(root.querySelectorAll('[data-row]')).toHaveLength(key === 'Enter' ? 2 : 1)
  if (key !== 'Enter') expect(root.querySelector('[data-text]')?.textContent).toBe(key === 'Tab' ? '\t' : ' ')
  input(root, '다음')
  expect(screen.getByText('다음')).toHaveAttribute('data-text', 'word')
  expect(screen.getByText('#보고서2')).toHaveClass('special')
})

it('splits the active word at the caret and joins lines with Backspace', () => {
  render(<EditorProvider data={[['보고서']]}><EditableRoot /></EditorProvider>)
  const root = screen.getByRole('textbox')
  fireEvent.doubleClick(screen.getByText('보고서'))
  fireEvent.keyDown(root, { key: 'ArrowLeft' })
  fireEvent.keyDown(root, { key: 'Enter' })
  expect(screen.getByText('보고')).toHaveClass('normal')
  expect(screen.getByText('서')).toHaveAttribute('data-text', 'word')
  fireEvent.keyDown(root, { key: 'Backspace' })
  expect(root.querySelectorAll('[data-row]')).toHaveLength(1)
  expect(screen.getByText('보고서')).toHaveAttribute('data-text', 'word')
  input(root, '용')
  expect(screen.getByText('보고용서')).toBeInTheDocument()
})

it('leaves the live composing text alone, restores its DOM and commits only the final syllable', () => {
  render(<EditorProvider data={[['기획팀', '#회의']]}><EditableRoot /></EditorProvider>)
  const root = screen.getByRole('textbox')
  const untouched = screen.getByText('#회의')
  fireEvent.doubleClick(screen.getByText('기획팀'))
  const live = screen.getByText('기획팀').firstChild!
  document.getSelection()!.collapse(live, 1)
  fireEvent.compositionStart(root)
  for (const value of ['ㅎ', '하', '한']) {
    live.nodeValue = '기' + value + '획팀'
    fireEvent.input(root, { inputType: 'insertCompositionText', isComposing: true, data: value })
    expect(screen.getByText('#회의')).toBe(untouched)
    expect(live.isConnected).toBe(true)
  }
  fireEvent.keyDown(root, { key: 'Enter', isComposing: true })
  fireEvent.compositionEnd(root, { data: '한' })
  expect(screen.getByText('기한획팀')).toHaveAttribute('data-text', 'word')
  expect(root.querySelectorAll('[data-row]')).toHaveLength(1)
  expect(screen.getByText('#회의')).toBe(untouched)
  fireEvent.compositionStart(root)
  live.nodeValue = '취소할 조합'
  fireEvent.compositionEnd(root, { data: '' })
  expect(screen.getByText('기한획팀')).toBeInTheDocument()
})

it('copies and cuts original words and pastes plain text with tabs and empty paragraphs', () => {
  render(<EditorProvider data={[[ '#원문' ]]}>
    <EditableRoot wordComponents={{ special: () => <div>화면 표시</div> }} />
  </EditorProvider>)
  const root = screen.getByRole('textbox')
  fireEvent.click(screen.getByText('화면 표시'))
  const clipboardData = { setData: vi.fn(), getData: () => 'A1\t#두\r\n\r\n셋' }
  fireEvent.copy(root, { clipboardData })
  expect(clipboardData.setData).toHaveBeenCalledWith('text/plain', '#원문')
  fireEvent.cut(root, { clipboardData })
  expect(screen.queryByText('화면 표시')).toBeNull()
  fireEvent.paste(root, { clipboardData })
  expect(root.querySelectorAll('[data-row]')).toHaveLength(3)
  expect(screen.getByText('A1')).toHaveClass('numeric')
  expect(screen.getByText('화면 표시')).toBeInTheDocument()
  expect(screen.getByText('셋')).toHaveAttribute('data-text', 'word')
})

it('restores backward selection and component identities through toolbar undo and keyboard redo', () => {
  render(<PoorTextEditor initialData={[[ '하나', '둘' ], ['셋']]} onApply={vi.fn()} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  const ids = () => Array.from(root.querySelectorAll<HTMLElement>('[data-word]'), n => n.dataset.node)
  const original = ids()
  const last = root.querySelectorAll('[data-edge=end]')[1].firstChild!
  const first = root.querySelector('[data-edge=start]')!.firstChild!
  document.getSelection()!.setBaseAndExtent(last, 0, first, 1)
  fireEvent.paste(root, { clipboardData: { getData: () => '붙여\n넣기' } })
  fireEvent.click(screen.getByLabelText('실행 취소'))
  expect(ids()).toEqual(original)
  expect(document.getSelection()!.anchorNode?.parentElement?.dataset.edge).toBe('end')
  expect(document.getSelection()!.focusNode?.parentElement?.dataset.edge).toBe('start')
  fireEvent.keyDown(root, { key: 'ArrowRight' })
  fireEvent.keyDown(root, { key: 'z', metaKey: true, shiftKey: true })
  expect(root).toHaveTextContent('붙여')
  expect(root).toHaveTextContent('넣기')
  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  input(root, '새')
  expect(screen.getByLabelText('다시 실행')).toBeDisabled()
})

it('undoes typing as a group and each IME composition as one event', () => {
  render(<PoorTextEditor initialData={[[]]} onApply={vi.fn()} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  input(root, 'a')
  input(root, 'b')
  fireEvent.compositionStart(root)
  fireEvent.compositionEnd(root, { data: '한' })
  expect(root).toHaveTextContent('ab한')
  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  expect(root).toHaveTextContent('ab')
  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  expect(root).not.toHaveTextContent('a')
  expect(screen.getByLabelText('실행 취소')).toBeDisabled()
})

it('recalculates type on custom word changes, preserves its ID and supports undo', () => {
  const apply = vi.fn()
  render(<PoorTextEditor initialData={[['#첫째', '고정']]} onApply={apply} onCancel={vi.fn()}
    wordComponents={{ special: ({ onChange }) =>
      <button onClick={() => onChange('A10')}>변경</button> }} />)
  const button = screen.getByText('변경')
  const id = button.parentElement?.dataset.node
  const fixed = screen.getByText('고정')
  fireEvent.click(button)
  expect(screen.getByText('A10')).toHaveClass('numeric')
  expect(screen.getByText('A10').parentElement?.dataset.node).toBe(id)
  expect(screen.getByText('고정')).toBe(fixed)
  fireEvent.click(screen.getByLabelText('실행 취소'))
  expect(screen.getByText('변경')).toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('다시 실행'))
  fireEvent.click(screen.getByText('적용'))
  expect(apply).toHaveBeenCalledWith([['A10', '고정']])
})

it('highlights the word touching the caret on either side of a separator, independently of selection', () => {
  render(<PoorTextEditor initialData={[['#앞', '뒤2']]} onApply={vi.fn()} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  const adjacent = () => Array.from(root.querySelectorAll<HTMLElement>('[data-caret-adjacent]'),
    word => [word.textContent, word.dataset.caretAdjacent])
  const left = () => fireEvent.keyDown(root, { key: 'ArrowLeft' })
  expect(adjacent()).toEqual([['뒤2', 'after']])
  left()
  expect(adjacent()).toEqual([['뒤2', 'before']])
  left()
  expect(adjacent()).toEqual([['#앞', 'after']])
  left()
  expect(adjacent()).toEqual([['#앞', 'before']])
  fireEvent.keyDown(root, { key: 'ArrowRight', shiftKey: true })
  expect(adjacent()).toEqual([])
  expect(screen.getByText('#앞').parentElement).toHaveClass('word-selected')
  expect(screen.getByLabelText('실행 취소')).toBeDisabled()
})

it('tracks native caret moves, ignores extra whitespace and restores the edge after undo', () => {
  render(<PoorTextEditor initialData={[['앞  뒤'], ['#이후']]} onApply={vi.fn()} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  const gap = root.querySelector('[data-text=separator]')!.firstChild!
  const place = (offset: number) => {
    document.getSelection()!.collapse(gap, offset)
    fireEvent(document, new Event('selectionchange'))
  }
  const adjacent = () => root.querySelector('[data-caret-adjacent]')?.textContent
  expect(adjacent()).toBe('#이후')
  place(1)
  expect(adjacent()).toBeUndefined()
  place(0)
  expect(adjacent()).toBe('앞')
  place(2)
  expect(adjacent()).toBe('뒤')
  input(root, '새')
  expect(adjacent()).toBeUndefined()
  expect(screen.getByText('앞')).toHaveClass('normal')
  expect(screen.getByText('새뒤')).toHaveAttribute('data-text', 'word')
  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  expect(adjacent()).toBe('뒤')
})

it.each([
  { shiftKey: false, side: 'before' },
  { shiftKey: true, side: 'after' },
])('confirms a whole edited word and places the caret $side it without inserting text', ({ shiftKey, side }) => {
  const apply = vi.fn()
  render(<PoorTextEditor initialData={[['앞', '보고서', '뒤']]} onApply={apply} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  const original = screen.getByText('보고서').parentElement!.dataset.node
  fireEvent.doubleClick(screen.getByText('보고서'))
  fireEvent.keyDown(root, { key: 'ArrowLeft' })
  input(root, '2')
  const plain = screen.getByText('보고2서')
  expect(plain).toHaveAttribute('data-text', 'word')
  const before = root.textContent
  expect(fireEvent.keyDown(root, { key: 'Enter', ctrlKey: true, shiftKey })).toBe(false)
  const word = screen.getByText('보고2서')
  expect(word).toHaveClass('numeric')
  expect(word.parentElement).toHaveAttribute('data-node', original)
  expect(word.parentElement).toHaveAttribute('data-caret-adjacent', side)
  expect(root.textContent).toBe(before)
  expect(root.querySelectorAll('[data-row]')).toHaveLength(1)
  const gaps = root.querySelectorAll('[data-text=separator]')
  expect(document.getSelection()!.focusNode).toBe(gaps[shiftKey ? 1 : 0].firstChild)
  expect(document.getSelection()!.focusOffset).toBe(shiftKey ? 0 : 1)

  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  expect(document.getSelection()!.focusNode).toBe(screen.getByText('보고2서').firstChild)
  expect(document.getSelection()!.focusOffset).toBe(3)
  fireEvent.keyDown(root, { key: 'y', ctrlKey: true })
  expect(screen.getByText('보고2서').parentElement).toHaveAttribute('data-caret-adjacent', side)
  fireEvent.click(screen.getByText('적용'))
  expect(apply).toHaveBeenCalledWith([['앞', '보고2서', '뒤']])
})

it('defers the shortcut during IME and ignores it without an active word', () => {
  render(<PoorTextEditor initialData={[[]]} onApply={vi.fn()} onCancel={vi.fn()} />)
  const root = screen.getByRole('textbox')
  fireEvent.keyDown(root, { key: 'Enter', ctrlKey: true })
  expect(screen.getByLabelText('실행 취소')).toBeDisabled()
  fireEvent.compositionStart(root)
  fireEvent.keyDown(root, { key: 'Enter', ctrlKey: true, isComposing: true })
  fireEvent.compositionEnd(root, { data: '한글' })
  expect(screen.getByText('한글').parentElement).toHaveAttribute('data-caret-adjacent', 'before')
  fireEvent.keyDown(root, { key: 'Enter', ctrlKey: true, shiftKey: true })
  expect(screen.getByText('한글').parentElement).toHaveAttribute('data-caret-adjacent', 'before')
  fireEvent.keyDown(root, { key: 'z', ctrlKey: true })
  expect(screen.getByText('한글')).toHaveAttribute('data-text', 'word')
  fireEvent.keyDown(root, { key: 'Enter', metaKey: true, shiftKey: true })
  expect(screen.getByText('한글').parentElement).toHaveAttribute('data-caret-adjacent', 'after')
})
