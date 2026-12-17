import { describe, it, expect } from 'vitest'
import { openDraft, scanWords, serialize } from './codec'
import { replaceRange, inputChange } from './editorReducer'
import { tokenize } from './tokenize'
import { commit, initialHistory, select, travel } from './history'
import { selectionAt, indexOfPoint } from './selection'
import type { Paragraph } from './types'

let id = 0
const nextId = () => String(++id)
const empty = () => openDraft([], nextId)
function insert(rows: readonly Paragraph[], from: number, text: string, to = from) {
  return replaceRange(rows, { from, to, text }, nextId)
}

describe('codec', () => {
  it('round-trips blank lines, unequal rows, tabs and the last pending word', () => {
    const { paragraphs } = insert(empty(), 0, '\r\n  오늘  보고\t완료 \r \t\n마지막\n')
    const data = [[], ['오늘', '보고', '완료'], [], ['마지막'], []]
    expect(paragraphs[1].text).toBe('  오늘  보고\t완료 ')
    expect(serialize(paragraphs)).toEqual(data)
    expect(serialize(openDraft(data, nextId))).toEqual(data)
    expect(serialize(empty())).toEqual([[]])
    expect(serialize([])).toEqual([[]])
  })

  it('uses UTF-16 offsets and excludes separator runs', () => {
    expect(scanWords('🦊  보고\t')).toEqual([{ from: 0, to: 2 }, { from: 4, to: 6 }])
    const rows = openDraft([['🦊'], [], ['보고']], nextId)
    for (let i = 0; i <= 6; i++) expect(indexOfPoint(rows, selectionAt(rows, i).focus)).toBe(i)
  })
})

describe('editing and formatting', () => {
  it('commits a word only on space or enter and excludes trailing spaces', () => {
    const draft = insert(empty(), 0, '보고').paragraphs
    const space = insert(draft, 2, ' ').paragraphs
    const again = insert(space, 3, ' ').paragraphs
    const tab = insert(draft, 2, '\t').paragraphs
    const enter = insert(draft, 2, '\n')
    expect(tokenize(draft[0])).toEqual([])
    expect(tokenize(tab[0])).toEqual([])
    for (const [row] of [space, again, enter.paragraphs]) {
      expect(tokenize(row, word => word === '보고' ? 'tag' : undefined))
        .toEqual([{ from: 0, to: 2, mark: 'tag' }])
    }
    expect(again[0].text).toBe('보고  ')
    expect(enter.selection.focus).toEqual({ paragraphId: enter.paragraphs[1].id, offset: 0 })
    expect(serialize(insert(empty(), 0, '\n').paragraphs)).toEqual([[], []])
  })

  it('preserves unaffected rows and recomputes tokens on split and merge', () => {
    const original = openDraft([['보고서'], ['@지민']], nextId)
    const split = insert(original, 2, '\n').paragraphs
    expect(split[0].id).toBe(original[0].id)
    expect(split[1].id).not.toBe(original[0].id)
    expect(split[2]).toBe(original[1])
    expect(serialize(split)).toEqual([['보고'], ['서'], ['@지민']])
    const merged = insert(split, 2, '', 3)
    expect(serialize(merged.paragraphs)).toEqual([['보고서'], ['@지민']])
    expect(tokenize(merged.paragraphs[0])).toEqual([{ from: 0, to: 3 }])
    expect(merged.selection.focus.offset).toBe(2)
  })

  it('distinguishes confirmed and pending words across a multiline paste and edit', () => {
    const original = openDraft([['#태그'], ['@지민']], nextId)
    const pasted = insert(original, 1, '새 09:10\n@이름\t#끝', 5).paragraphs
    expect(tokenize(pasted[0]).map(t => t.mark)).toEqual(['tag', 'time'])
    expect(tokenize(pasted[1])).toEqual([])
    expect(serialize(pasted)).toEqual([['#새', '09:10'], ['@이름', '#끝지민']])
    const edited = insert(original, 2, '추가').paragraphs
    expect(tokenize(edited[0])).toEqual([])
    expect(tokenize(edited[1])[0].mark).toBe('mention')
  })

  it('derives a single change for repeated text, deletion and replacement', () => {
    expect(inputChange('aaa', 'aaaa', 1, 1)).toEqual({ from: 1, to: 1, text: 'a' })
    expect(inputChange('a\n\nb', 'a\nb', 2, 2, 1)).toEqual({ from: 1, to: 2, text: '' })
    expect(inputChange('앞\n뒤', '앞뒤', 2, 2)).toEqual({ from: 1, to: 2, text: '' })
    expect(inputChange('abc', 'a글', 1, 3)).toEqual({ from: 1, to: 3, text: '글' })
  })
})

describe('history', () => {
  it('groups contiguous typing and restores confirmation, selection and redo state', () => {
    const rows = empty()
    let state = initialHistory({ paragraphs: rows, selection: selectionAt(rows, 0) })
    state = commit(state, insert(rows, 0, '#'), true)
    state = commit(state, insert(state.present.paragraphs, 1, 'a'), true)
    expect(state.past).toHaveLength(1)
    const typed = state.present
    state = commit(state, insert(typed.paragraphs, 2, ' '))
    expect(tokenize(state.present.paragraphs[0])[0].mark).toBe('tag')
    const undone = travel(state, 'undo')
    expect(undone.present).toBe(typed)
    expect(tokenize(undone.present.paragraphs[0])).toEqual([])
    const moved = select(undone, selectionAt(typed.paragraphs, 1, 0))
    expect(travel(moved, 'redo').present).toEqual(state.present)
    expect(commit(moved, insert(typed.paragraphs, 0, '새', 1)).future).toHaveLength(0)
  })
})
