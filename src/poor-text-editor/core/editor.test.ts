import { describe, it, expect } from 'vitest'
import { openDraft, serialize } from './codec'
import { replaceRange } from './editorReducer'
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
    expect(tokenize(openDraft([['🦊  보고\t']], nextId)[0])).toMatchObject([{ from: 0, to: 2 }, { from: 4, to: 6 }])
    const rows = openDraft([['🦊'], [], ['보고']], nextId)
    for (let i = 0; i <= 6; i++) expect(indexOfPoint(rows, selectionAt(rows, i).focus)).toBe(i)
  })
})

describe('editing and formatting', () => {
  it('formats every word and prioritizes prefixes over embedded digits', () => {
    const words = ['오늘', 'Apple', '@지민', '!', '*', '#', '*중요', '#회의', '#123', '*보고서2', '123', '14:00', 'A10', '보고서２']
    const tokens = tokenize(openDraft([words], nextId)[0])
    expect(tokens.every(token => token.status === 'confirmed')).toBe(true)
    expect(tokens.map(token => token.mark)).toEqual([
      'normal', 'normal', 'normal', 'normal',
      'special', 'special', 'special', 'special', 'special', 'special',
      'numeric', 'numeric', 'numeric', 'numeric',
    ])
  })

  it('applies a cross-paragraph replacement without changing the original snapshot', () => {
    const rows = openDraft([['#1', '앞'], ['뒤', 'A10'], ['그대로']], nextId)
    const preview = insert(rows, 3, '한글', 6).paragraphs
    expect(tokenize(preview[0])).toEqual([
      { from: 0, to: 2, mark: 'special', status: 'confirmed' },
      { from: 3, to: 5, mark: 'normal', status: 'pending' },
      { from: 6, to: 9, mark: 'numeric', status: 'confirmed' },
    ])
    expect(preview[1]).toBe(rows[2])
    expect(serialize(rows)).toEqual([['#1', '앞'], ['뒤', 'A10'], ['그대로']])
  })

  it('commits a word on space, tab or enter and excludes the separator', () => {
    const draft = insert(empty(), 0, '보고').paragraphs
    const space = insert(draft, 2, ' ').paragraphs
    const again = insert(space, 3, ' ').paragraphs
    const tab = insert(draft, 2, '\t').paragraphs
    const enter = insert(draft, 2, '\n')
    expect(tokenize(draft[0])).toEqual([{ from: 0, to: 2, mark: 'normal', status: 'pending' }])
    for (const [row] of [space, again, tab, enter.paragraphs]) {
      expect(tokenize(row, word => word === '보고' ? 'special' : 'normal'))
        .toEqual([{ from: 0, to: 2, mark: 'special', status: 'confirmed' }])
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
    expect(tokenize(merged.paragraphs[0])).toEqual([{ from: 0, to: 3, mark: 'normal', status: 'confirmed' }])
    expect(merged.selection.focus.offset).toBe(2)
  })

  it('distinguishes confirmed and pending words across a multiline paste and edit', () => {
    const original = openDraft([['#태그'], ['@지민']], nextId)
    const pasted = insert(original, 1, '새 09:10\n@이름\t#끝', 5).paragraphs
    expect(tokenize(pasted[0]).map(t => [t.mark, t.status])).toEqual([
      ['special', 'confirmed'], ['numeric', 'confirmed'],
    ])
    expect(tokenize(pasted[1]).map(t => t.status)).toEqual(['confirmed', 'pending'])
    expect(serialize(pasted)).toEqual([['#새', '09:10'], ['@이름', '#끝지민']])
    const edited = insert(original, 2, '추가').paragraphs
    expect(tokenize(edited[0])[0].status).toBe('pending')
    expect(tokenize(edited[1])[0]).toMatchObject({ mark: 'normal', status: 'confirmed' })
  })

  it('removes the intended duplicate without changing the other ID', () => {
    const rows = openDraft([['abc', 'abc']], nextId)
    expect(insert(rows, 0, '', 4).paragraphs[0].children[0]).toBe(rows[0].children[2])
    expect(insert(rows, 3, '', 7).paragraphs[0].children[0]).toBe(rows[0].children[0])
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
    expect(tokenize(state.present.paragraphs[0])[0]).toMatchObject({ mark: 'special', status: 'confirmed' })
    const undone = travel(state, 'undo')
    expect(undone.present).toBe(typed)
    expect(tokenize(undone.present.paragraphs[0])[0].status).toBe('pending')
    const moved = select(undone, selectionAt(typed.paragraphs, 1, 0))
    expect(travel(moved, 'redo').present).toEqual(state.present)
    expect(commit(moved, insert(typed.paragraphs, 0, '새', 1)).future).toHaveLength(0)
  })
})

it('retains distinct identities across repeated words, insertions and line splits', () => {
  const rows = openDraft([['같음', '같음']], nextId)
  const [first, space, last] = rows[0].children
  expect(first.id).not.toBe(last.id)
  const [extended] = insert(rows, 0, '같음  \t').paragraphs
  expect(extended.children[1]).toMatchObject({ kind: 'separator', text: '  \t' })
  expect(extended.children[2]).toBe(first)
  expect(extended.children[3]).toBe(space)
  expect(extended.children[4]).toBe(last)
  const split = insert(rows, 1, '\n').paragraphs
  expect(split[1].children.at(-1)).toBe(last)
  const ids = split.flatMap(row => row.children.map(node => node.id))
  expect(new Set(ids).size).toBe(ids.length)
})
