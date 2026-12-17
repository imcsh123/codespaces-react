import type { EditorSelection, Paragraph, Point, Snapshot } from '../core/types'
import { ranges } from '../core/wordNode'

// Count model characters, never renderer labels, icons or zero-width caret stops.
function readPoint(root: HTMLElement, rows: readonly Paragraph[], node: Node, offset: number): Point | null {
  if (node === root) {
    const row = rows[Math.min(offset, rows.length - 1)]
    return { paragraphId: row.id, offset: offset >= rows.length ? row.text.length : 0 }
  }
  const element = node instanceof Element ? node : node.parentElement
  const line = element?.closest<HTMLElement>('[data-row]')
  if (!line || line.parentNode !== root) return null
  const row = rows.find(item => item.id === line.dataset.row)
  if (!row) return null
  const at = (offset: number) => ({ paragraphId: row.id, offset })
  const leaf = node === line ? line.children[offset] : element?.closest('[data-node],[data-edge]')
  if (!leaf || leaf.getAttribute('data-edge') === 'end') return at(row.text.length)
  if (leaf.hasAttribute('data-edge')) return at(0)
  const part = ranges(row).find(item => item.node.id === leaf.getAttribute('data-node'))
  if (!part) return null
  if (node === line) return at(part.from)
  if (leaf.hasAttribute('data-word') || node === leaf) return at(offset ? part.to : part.from)
  return at(Math.min(part.from + offset, part.to))
}

export function readSelection(root: HTMLElement, rows: readonly Paragraph[]): EditorSelection | null {
  const sel = root.ownerDocument.getSelection()
  if (!sel?.anchorNode || !sel.focusNode || !root.contains(sel.anchorNode) || !root.contains(sel.focusNode)) return null
  const anchor = readPoint(root, rows, sel.anchorNode, sel.anchorOffset)
  const focus = readPoint(root, rows, sel.focusNode, sel.focusOffset)
  return anchor && focus ? { anchor, focus } : null
}

function locate(root: HTMLElement, rows: readonly Paragraph[], point: Point): [Node, number] {
  const index = rows.findIndex(row => row.id === point.paragraphId)
  const row = rows[index]
  const line = root.children[index]
  const offset = point.offset
  const edge = offset === 0 ? 'start' : offset === row.text.length ? 'end' : null
  if (edge) {
    const stop = line.querySelector(`[data-edge="${edge}"]`)
    if (stop?.firstChild) return [stop.firstChild, edge === 'start' ? 1 : 0]
  }
  const parts = ranges(row)
  const part = parts.find(({ node, from, to }) =>
    from <= offset && offset <= to && (node.kind === 'separator' || node.status !== 'confirmed'))
  if (part) {
    const leaf = line.querySelector(`[data-node="${part.node.id}"]`)
    if (leaf?.firstChild) return [leaf.firstChild, offset - part.from]
  }
  // A restored point in a newly confirmed word snaps to its nearest edge.
  const word = parts.find(p => p.from < offset && offset < p.to)
  if (word) return locate(root, rows, { ...point, offset: offset - word.from < word.to - offset ? word.from : word.to })
  return [line, 0]
}

export function restoreSelection(root: HTMLElement, { paragraphs, selection }: Snapshot) {
  const [a, start] = locate(root, paragraphs, selection.anchor)
  const [b, end] = locate(root, paragraphs, selection.focus)
  root.ownerDocument.getSelection()?.setBaseAndExtent(a, start, b, end)
}
