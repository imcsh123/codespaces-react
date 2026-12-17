import type { Paragraph, Token } from './types'

export function openDraft(data: string[][], nextId: () => string): Paragraph[] {
  return (data.length ? data : [[]]).map(words => ({
    id: nextId(),
    text: words.join(' '),
  }))
}

export function scanWords(text: string): Token[] {
  return Array.from(text.matchAll(/[^ \t]+/g), match => ({
    from: match.index,
    to: match.index + match[0].length,
  }))
}

export function serialize(rows: readonly Paragraph[]): string[][] {
  if (!rows.length) return [[]]
  return rows.map(({ text }) =>
    scanWords(text).map(({ from, to }) => text.slice(from, to)))
}
