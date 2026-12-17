import { scanWords } from './codec'
import { demoFormat, type Formatter } from './formatting'
import type { Paragraph } from './types'

export function tokenize(row: Paragraph, format: Formatter = demoFormat) {
  const pending = new Set(row.pending?.map(range => range.from))
  return scanWords(row.text)
    .filter(token => !pending.has(token.from))
    .map(token => ({ ...token, mark: format(row.text.slice(token.from, token.to)) }))
}
