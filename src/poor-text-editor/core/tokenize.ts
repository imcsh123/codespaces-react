import type { Formatter } from './formatting'
import type { Paragraph } from './types'
import { ranges } from './wordNode'

export function tokenize(row: Paragraph, format?: Formatter) {
  return ranges(row).flatMap(({ from, to, node }) => node.kind === 'word'
    ? [{ from, to, mark: format ? format(node.text) : node.wordType, status: node.status }]
    : [])
}
