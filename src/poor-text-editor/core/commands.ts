import { makeNode, paragraph, ranges } from './wordNode'
import type { CaretSide, Paragraph, Snapshot, TextRange } from './types'
import { indexOfPoint, samePoint, selectionAt } from './selection'

export function wordRange(rows: readonly Paragraph[], id: string): TextRange {
  let from = 0
  for (const row of rows) {
    for (const node of row.children) {
      const to = from + node.text.length
      if (node.id === id) return { from, to }
      from = to
    }
    from++
  }
  throw new Error('Unknown editor node')
}

export function bounds({ paragraphs, selection }: Snapshot) {
  const anchor = indexOfPoint(paragraphs, selection.anchor)
  const focus = indexOfPoint(paragraphs, selection.focus)
  return { from: Math.min(anchor, focus), to: Math.max(anchor, focus), anchor, focus }
}

// An editing mode change alone does not create an undo step.
export function activate(rows: readonly Paragraph[], id?: string) {
  return rows.map(row => {
    let changed = false
    const nodes = row.children.map(node => {
      if (node.kind === 'separator') return node
      const status = node.id === id ? 'pending' : 'confirmed'
      if (node.status === status) return node
      changed = true
      return { ...node, status } as const
    })
    return changed ? paragraph(row.id, nodes) : row
  })
}

export function selectWord(rows: readonly Paragraph[], id: string, edit: boolean): Snapshot {
  const { from, to } = wordRange(rows, id)
  const paragraphs = activate(rows, edit ? id : undefined)
  return { paragraphs, selection: selectionAt(paragraphs, edit ? to : from, to) }
}

export function confirmWord(snapshot: Snapshot, side: CaretSide): Snapshot {
  const { anchor, focus } = snapshot.selection
  if (!samePoint(anchor, focus)) return snapshot

  const index = snapshot.paragraphs.findIndex(row => row.id === focus.paragraphId)
  const row = snapshot.paragraphs[index]
  const part = ranges(row).find(({ from, to, node }) =>
    node.kind === 'word' && node.status === 'pending' && from <= focus.offset && focus.offset <= to)
  if (!part) return snapshot

  const paragraphs = snapshot.paragraphs.slice()
  const children = row.children.map(node =>
    node === part.node && node.kind === 'word' ? { ...node, status: 'confirmed' as const } : node)
  paragraphs[index] = paragraph(row.id, children)
  const point = { paragraphId: row.id, offset: side === 'before' ? part.from : part.to }
  return { paragraphs, selection: { anchor: point, focus: point } }
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

export function step(rows: readonly Paragraph[], index: number, direction: -1 | 1, atomic: boolean) {
  let base = 0
  for (const row of rows) {
    const end = base + row.text.length
    if (index <= end) {
      if (direction === -1 && index === base) return Math.max(0, index - 1)
      if (direction === 1 && index === end) return row === rows.at(-1) ? end : end + 1
      const inside = index - base + (direction < 0 ? -1 : 0)
      if (atomic) {
        const part = ranges(row).find(range => range.from <= inside && range.to > inside)
        if (part?.node.kind === 'word' && part.node.status === 'confirmed') {
          return base + (direction < 0 ? part.from : part.to)
        }
      }
      const segment = graphemes.segment(row.text).containing(inside)!
      return base + segment.index + (direction < 0 ? 0 : segment.segment.length)
    }
    base = end + 1
  }
  return index
}

export function navigate(snapshot: Snapshot, direction: -1 | 1, shift: boolean) {
  const { from, to, focus, anchor } = bounds(snapshot)
  const next = from !== to && !shift ? (direction < 0 ? from : to)
    : step(snapshot.paragraphs, focus, direction, true)
  return selectionAt(snapshot.paragraphs, shift ? anchor : next, next)
}

export function deletion(snapshot: Snapshot, direction: -1 | 1) {
  const { from, to } = bounds(snapshot)
  if (from !== to) return { from, to, text: '' }
  const other = step(snapshot.paragraphs, from, direction, false)
  return { from: Math.min(from, other), to: Math.max(from, other), text: '' }
}

// Explicit component updates are already confirmed. Reuse the word ID so a
// component changing its own label can keep its local React state.
export function changeWord(rows: readonly Paragraph[], id: string, text: string): Snapshot {
  const { from } = wordRange(rows, id)
  const paragraphs = rows.map(row => {
    const index = row.children.findIndex(node => node.id === id)
    if (index < 0) return row
    const children = [...row.children]
    children[index] = makeNode(id, text, 'confirmed')
    return paragraph(row.id, children)
  })
  return { paragraphs, selection: selectionAt(paragraphs, from + text.length) }
}
