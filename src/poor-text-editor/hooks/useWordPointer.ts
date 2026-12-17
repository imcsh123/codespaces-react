import { useRef, type PointerEvent, type MouseEvent } from 'react'
import { wordRange } from '../core/commands'
import { select } from '../core/history'
import { selectionAt } from '../core/selection'
import { useSession } from '../store/EditorProvider'

const controls = 'button,a,input,select,textarea,[role=button],[data-word-control]'

function wordAt(target: EventTarget) {
  const element = target as Element
  if (element.closest(controls)) return
  return element.closest<HTMLElement>('[data-word]')?.dataset.node
}

export function useWordPointer(command: (id: string, action: 'select' | 'edit') => void) {
  const { history, ime } = useSession()
  const dragRef = useRef<{ id: string, x: number, y: number, moved: boolean } | null>(null)

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    dragRef.current = null
    const id = wordAt(event.target)
    if (!id || event.button !== 0 || ime.getState().active) return
    dragRef.current = { id, x: event.clientX, y: event.clientY, moved: false }
    // Native selection cannot reliably cross contentEditable=false widgets.
    if (event.pointerType === 'mouse') event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || !(event.buttons & 1) || event.pointerType === 'touch') return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
    const root = event.currentTarget
    if (!drag.moved) root.setPointerCapture(event.pointerId)
    drag.moved = true
    const element = root.ownerDocument.elementFromPoint(event.clientX, event.clientY)
    if (!element || !root.contains(element)) return
    const id = element.closest<HTMLElement>('[data-node]')?.dataset.node
    if (!id) return
    const state = history.getState()
    const rows = state.present.paragraphs
    const start = wordRange(rows, drag.id)
    const end = wordRange(rows, id)
    const backwards = start.from > end.from
    history.setState(select(state, selectionAt(rows,
      backwards ? start.to : start.from, backwards ? end.from : end.to)))
  }

  function onWord(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || dragRef.current?.moved || ime.getState().active) return
    const id = wordAt(event.target)
    if (id) command(id, event.type === 'dblclick' ? 'edit' : 'select')
  }

  return { onPointerDown, onPointerMove, onClick: onWord, onDoubleClick: onWord }
}
