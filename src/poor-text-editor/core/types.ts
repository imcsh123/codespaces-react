import type { Mark } from './formatting'

export interface TextRange {
  from: number
  to: number
}

export interface WordNode {
  readonly id: string
  readonly kind: 'word'
  readonly text: string
  readonly wordType: Mark
  readonly status: 'confirmed' | 'pending'
}

export interface SeparatorNode {
  readonly id: string
  readonly kind: 'separator'
  readonly text: string
}

export type InlineNode = WordNode | SeparatorNode

export interface Paragraph {
  readonly id: string
  readonly children: readonly InlineNode[]
  /** Cached plain text for UTF-16 offset calculations, derived from children. */
  readonly text: string
}

export interface Point {
  paragraphId: string
  offset: number
}

export type CaretSide = 'before' | 'after'

export interface EditorSelection {
  anchor: Point
  focus: Point
}

export interface Snapshot {
  paragraphs: readonly Paragraph[]
  selection: EditorSelection
}
