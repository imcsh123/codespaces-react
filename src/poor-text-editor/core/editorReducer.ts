import { scanWords } from './codec'
import { pointAt, selectionAt } from './selection'
import type { Paragraph, Snapshot } from './types'

export interface Change {
  from: number
  to: number
  text: string
}

// Positions in a Change are UTF-16 offsets in the textarea, including line feeds.
export function replaceRange(rows: readonly Paragraph[], change: Change, nextId: () => string): Snapshot {
  const { from, to } = change
  const text = change.text.replace(/\r\n?/g, '\n')
  const start = pointAt(rows, from)
  const end = pointAt(rows, to)
  const first = rows.findIndex(row => row.id === start.paragraphId)
  const last = rows.findIndex(row => row.id === end.paragraphId)
  const left = rows[first]
  const right = rows[last]
  const prefix = left.text.slice(0, start.offset)
  const suffix = right.text.slice(end.offset)
  const insertionEnd = prefix.length + text.length
  const leftPending = new Set(left.pending?.map(token => token.from))
  const rightPending = new Set(right.pending?.map(token => token.to))

  // Only re-scan the affected paragraphs. Retain pending status on both sides
  // of a split, and confirm only words immediately before a new space or LF.
  const combined = prefix + text + suffix
  let base = 0
  const changed = combined.split('\n').map((line, index) => {
    const pending = scanWords(line).filter(token => {
      const a = base + token.from
      const b = base + token.to
      if (b >= prefix.length && b < insertionEnd && /[ \n]/.test(combined[b])) return false
      if (b <= prefix.length) return leftPending.has(a)
      const wasPending = rightPending.has(b - insertionEnd + end.offset)
      if (a >= insertionEnd) return wasPending
      if (!text) return leftPending.has(a) || wasPending
      return true
    })
    base += line.length + 1
    return { id: index === 0 ? left.id : nextId(), text: line, pending }
  })
  const paragraphs = [...rows.slice(0, first), ...changed, ...rows.slice(last + 1)]
  return { paragraphs, selection: selectionAt(paragraphs, from + text.length) }
}

// Prefer the actual selection over a longest-prefix diff in repeated text.
// Native deletion, autocorrect and other unexpected edits use the fallback.
export function inputChange(before: string, after: string, start: number, end: number, caret = start): Change {
  const inserted = after.length - before.length + end - start
  if (inserted >= 0 && after.startsWith(before.slice(0, start)) &&
    after.endsWith(before.slice(end))) {
    return { from: start, to: end, text: after.slice(start, start + inserted) }
  }
  let from = 0
  // After Backspace in a run of identical characters, the new caret identifies
  // which occurrence was removed (including repeated paragraph boundaries).
  const limit = Math.min(start, caret)
  while (from < limit && before[from] === after[from]) from++
  let to = before.length
  let tail = after.length
  while (to > from && tail > from && before[to - 1] === after[tail - 1]) {
    to--
    tail--
  }
  return { from, to, text: after.slice(from, tail) }
}
