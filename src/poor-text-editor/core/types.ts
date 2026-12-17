export interface Token {
  from: number
  to: number
}

export interface Paragraph {
  id: string
  text: string
  pending?: readonly Token[]
}

export interface Point {
  paragraphId: string
  offset: number
}

export interface EditorSelection {
  anchor: Point
  focus: Point
}

export interface Snapshot {
  paragraphs: readonly Paragraph[]
  selection: EditorSelection
}
