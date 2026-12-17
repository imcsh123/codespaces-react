import { formatWord } from './formatting'
import type { InlineNode, Paragraph, WordNode } from './types'

export function paragraph(id: string, children: readonly InlineNode[]): Paragraph {
  return { id, children, text: children.map(node => node.text).join('') }
}

export function ranges(row: Paragraph) {
  let offset = 0
  return row.children.map(node => {
    const from = offset
    offset += node.text.length
    return { node, from, to: offset }
  })
}

export function makeNode(id: string, text: string, status: WordNode['status']): InlineNode {
  if (/^[ \t]/.test(text)) return { id, kind: 'separator', text }
  return { id, kind: 'word', text, wordType: formatWord(text), status }
}

export function runs(text: string) {
  return Array.from(text.matchAll(/[ \t]+|[^ \t]+/g), match => ({
    from: match.index, to: match.index + match[0].length, text: match[0],
  }))
}
