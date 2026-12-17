import type { EditorSelection, Paragraph, Point } from './types'

export function pointAt(rows: readonly Paragraph[], offset: number): Point {
  for (const row of rows) {
    if (offset <= row.text.length) return { paragraphId: row.id, offset }
    offset -= row.text.length + 1
  }
  const last = rows[rows.length - 1]
  return { paragraphId: last.id, offset: last.text.length }
}

export function indexOfPoint(rows: readonly Paragraph[], point: Point) {
  let index = 0
  for (const row of rows) {
    if (row.id === point.paragraphId) return index + point.offset
    index += row.text.length + 1
  }
  throw new Error('Unknown paragraph')
}

export function selectionAt(rows: readonly Paragraph[], anchor: number, focus = anchor): EditorSelection {
  return { anchor: pointAt(rows, anchor), focus: pointAt(rows, focus) }
}

export function samePoint(a: Point, b: Point) {
  return a.paragraphId === b.paragraphId && a.offset === b.offset
}

export function sameSelection(a: EditorSelection, b: EditorSelection) {
  return samePoint(a.anchor, b.anchor) && samePoint(a.focus, b.focus)
}
