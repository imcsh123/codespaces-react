import { makeNode, paragraph, ranges, runs } from './wordNode'
import { pointAt, selectionAt } from './selection'
import type { InlineNode, Paragraph, Snapshot, TextRange } from './types'

export interface Change extends TextRange {
  text: string
}

// Offsets count only model text and paragraph separators, in UTF-16 units.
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
  // Match by surviving prefix/suffix positions, never by word value. This
  // preserves component identity even when identical words move to a new row.
  const starts = new Map<number, InlineNode>()
  const ends = new Map<number, InlineNode>()
  for (const part of ranges(left)) {
    if (part.from < start.offset) starts.set(part.from, part.node)
  }
  for (const part of ranges(right)) {
    if (part.to > end.offset) ends.set(insertionEnd + part.to - end.offset, part.node)
  }
  const used = new Set<string>()
  const combined = prefix + text + suffix
  let base = 0
  const changed = combined.split('\n').map((line, index) => {
    const children = runs(line).map(run => {
      const a = base + run.from
      const b = base + run.to
      const prior = starts.get(a) ?? ends.get(b)
      const old = prior && !used.has(prior.id) ? prior : undefined
      if (old) used.add(old.id)
      const inserted = a < insertionEnd && b > prefix.length && text.length > 0
      const delimited = b >= prefix.length && b < insertionEnd
      const editing = prior?.kind === 'word' &&
        (prior.status === 'pending' || (!text && run.text.length < prior.text.length))
      const status = !delimited && (inserted || editing) ? 'pending' : 'confirmed'
      if (old?.text === run.text && (old.kind === 'separator' || old.status === status)) return old
      return makeNode(old?.id ?? nextId(), run.text, status)
    })
    base += line.length + 1
    return paragraph(index === 0 ? left.id : nextId(), children)
  })
  const paragraphs = [...rows.slice(0, first), ...changed, ...rows.slice(last + 1)]
  return { paragraphs, selection: selectionAt(paragraphs, from + text.length) }
}
