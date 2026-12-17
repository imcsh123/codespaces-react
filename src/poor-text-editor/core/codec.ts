import type { Paragraph } from './types'
import { makeNode, paragraph, runs } from './wordNode'

export function openDraft(data: string[][], nextId: () => string): Paragraph[] {
  return (data.length ? data : [[]]).map(words => paragraph(nextId(),
    runs(words.join(' ')).map(run => makeNode(nextId(), run.text, 'confirmed'))))
}

export function serialize(rows: readonly Paragraph[]): string[][] {
  if (!rows.length) return [[]]
  return rows.map(row => row.children.filter(node => node.kind === 'word').map(word => word.text))
}
