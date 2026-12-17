import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useSession } from '../store/EditorProvider'
import { commit, select, travel } from '../core/history'
import { inputChange, replaceRange } from '../core/editorReducer'
import { indexOfPoint, selectionAt } from '../core/selection'
import { serialize } from '../core/codec'
import type { Snapshot } from '../core/types'

function readSelection(field: HTMLTextAreaElement, { paragraphs }: Snapshot) {
  const { selectionStart: start, selectionEnd: end, selectionDirection } = field
  return selectionDirection === 'backward'
    ? selectionAt(paragraphs, end, start)
    : selectionAt(paragraphs, start, end)
}

function restoreSelection(field: HTMLTextAreaElement, { paragraphs, selection }: Snapshot) {
  const a = indexOfPoint(paragraphs, selection.anchor)
  const b = indexOfPoint(paragraphs, selection.focus)
  field.setSelectionRange(Math.min(a, b), Math.max(a, b), a > b ? 'backward' : 'forward')
}

export function useEditorInput(onApply: (data: string[][]) => void, focusToolbar: () => void) {
  const { history, initialText, nextId } = useSession()
  const ref = useRef<HTMLTextAreaElement>(null)
  const previousRef = useRef(initialText)
  const composingRef = useRef(false)
  const applyAfterCompositionRef = useRef(false)
  const [composition, setComposition] = useState<string | null>(null)

  function rememberSelection() {
    const field = ref.current!
    if (composingRef.current || field.value !== previousRef.current) return
    history.setState(state => select(state, readSelection(field, state.present)))
  }

  function sync(inputType: string) {
    const field = ref.current!
    if (composingRef.current) {
      setComposition(field.value)
      return
    }
    const value = field.value
    if (value === previousRef.current) return
    const state = history.getState()
    const { paragraphs, selection } = state.present
    const a = indexOfPoint(paragraphs, selection.anchor)
    const b = indexOfPoint(paragraphs, selection.focus)
    const change = inputChange(previousRef.current, value, Math.min(a, b), Math.max(a, b), field.selectionStart)
    const next = replaceRange(paragraphs, change, nextId)
    const typing = inputType === 'insertText' && a === b && change.from === change.to &&
      !/[ \t\n]/.test(change.text)
    previousRef.current = value
    history.setState(commit(state, { ...next, selection: readSelection(field, next) }, typing))
  }

  function move(direction: 'undo' | 'redo') {
    if (composingRef.current) return
    const field = ref.current!
    rememberSelection()
    const state = history.getState()
    const next = travel(state, direction)
    if (next === state) return
    history.setState(next)
    previousRef.current = next.present.paragraphs.map(row => row.text).join('\n')
    field.value = previousRef.current
    field.focus({ preventScroll: true })
    restoreSelection(field, next.present)
  }

  // The native textarea owns its value and IME. Observe a single input event
  // per change, intercepting only history and commands that need custom behavior.
  useEffect(() => {
    const field = ref.current!
    function beforeInput(event: InputEvent) {
      if (composingRef.current || event.isComposing) return
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault()
        move(event.inputType === 'historyUndo' ? 'undo' : 'redo')
      } else {
        rememberSelection()
      }
    }
    field.addEventListener('beforeinput', beforeInput)
    return () => field.removeEventListener('beforeinput', beforeInput)
  })

  useEffect(() => {
    const field = ref.current!
    field.focus()
    restoreSelection(field, history.getState().present)
  }, [history])

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    const key = event.key.toLowerCase()
    if (key === 'escape') {
      event.preventDefault()
      focusToolbar()
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
      event.preventDefault()
      move(key === 'y' || event.shiftKey ? 'redo' : 'undo')
    } else if (key === 'tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      rememberSelection()
      const field = event.currentTarget
      field.setRangeText('\t', field.selectionStart, field.selectionEnd, 'end')
      sync('tab')
    }
  }

  function apply() {
    if (composingRef.current) {
      applyAfterCompositionRef.current = true
      return
    }
    onApply(serialize(history.getState().present.paragraphs))
  }

  const bindings = {
    ref, defaultValue: initialText, onKeyDown, onSelect: rememberSelection,
    onInput: (event: FormEvent<HTMLTextAreaElement>) => sync((event.nativeEvent as InputEvent).inputType),
    onCompositionStart() {
      rememberSelection()
      composingRef.current = true
      setComposition(ref.current!.value)
    },
    onCompositionEnd() {
      composingRef.current = false
      setComposition(null)
      sync('composition')
      if (applyAfterCompositionRef.current) {
        applyAfterCompositionRef.current = false
        apply()
      }
    },
  }
  return { bindings, composition, move, apply }
}
