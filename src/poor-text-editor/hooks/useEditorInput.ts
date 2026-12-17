import { useEffect, useLayoutEffect, useRef, type ClipboardEvent, type CompositionEvent, type KeyboardEvent } from 'react'
import { useStore } from 'zustand'
import { useSession } from '../store/EditorProvider'
import { activate, bounds, confirmWord, deletion, navigate } from '../core/commands'
import type { CaretSide } from '../core/types'
import { replaceRange, type Change } from '../core/editorReducer'
import { commit, select } from '../core/history'
import { selectionAt } from '../core/selection'
import { ranges } from '../core/wordNode'
import { observeComposition } from './composition'
import { readSelection, restoreSelection } from './domSelection'

export function useEditorInput() {
  const { history, nextId, ime, move, rootRef: ref, toolbarRef } = useSession()
  const snapshot = useStore(history, state => state.present)
  const nativeSelectionRef = useRef(false)
  const rollbackRef = useRef<(() => void) | null>(null)
  const confirmAfterImeRef = useRef<CaretSide | null>(null)

  function remember() {
    const root = ref.current!
    if (rollbackRef.current || root.ownerDocument.activeElement !== root) return
    const state = history.getState()
    const range = readSelection(root, state.present.paragraphs)
    if (!range) return
    const next = select(state, range)
    if (next !== state) {
      nativeSelectionRef.current = true
      history.setState(next)
    }
  }

  function edit(change: Change, typing = false) {
    if (!change.text && change.from === change.to) return
    const state = history.getState()
    const next = replaceRange(state.present.paragraphs, change, nextId)
    // Joining two words can leave the caret inside a non-editable widget.
    // Keep that word open so the next character lands at the join.
    if (!change.text) {
      const { paragraphId, offset } = next.selection.focus
      const row = next.paragraphs.find(row => row.id === paragraphId)!
      const part = ranges(row).find(range => range.from < offset && offset < range.to)
      if (part?.node.kind === 'word' && part.node.status === 'confirmed') {
        next.paragraphs = activate(next.paragraphs, part.node.id)
      }
    }
    nativeSelectionRef.current = false
    history.setState(commit(state, next, typing && change.from === change.to))
  }

  function insert(text: string) {
    edit({ ...bounds(history.getState().present), text }, !/[ \t\n]/.test(text))
  }

  function confirm(side: CaretSide) {
    const state = history.getState()
    const next = confirmWord(state.present, side)
    if (next === state.present) return
    nativeSelectionRef.current = false
    history.setState(commit(state, next))
  }

  useLayoutEffect(() => {
    ref.current!.focus()
  }, [ref])

  useLayoutEffect(() => {
    const root = ref.current!
    if (!nativeSelectionRef.current && root.ownerDocument.activeElement === root && !rollbackRef.current) {
      restoreSelection(root, snapshot)
    }
    nativeSelectionRef.current = false
  }, [snapshot, ref])

  useEffect(() => {
    const root = ref.current!
    function beforeInput(event: InputEvent) {
      if (event.isComposing || rollbackRef.current || event.target !== root) return
      event.preventDefault()
      remember()
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        nativeSelectionRef.current = false
        move(event.inputType === 'historyUndo' ? 'undo' : 'redo')
      } else if (event.inputType === 'insertText' || event.inputType === 'insertReplacementText') {
        if (event.data) insert(event.data)
      } else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
        insert('\n')
      } else if (event.inputType.startsWith('delete')) {
        edit(deletion(history.getState().present, event.inputType.endsWith('Forward') ? 1 : -1))
      }
    }
    root.ownerDocument.addEventListener('selectionchange', remember)
    root.addEventListener('beforeinput', beforeInput)
    return () => {
      root.ownerDocument.removeEventListener('selectionchange', remember)
      root.removeEventListener('beforeinput', beforeInput)
    }
  })

  useEffect(() => () => { rollbackRef.current?.() }, [])

  function onCompositionStart(event: CompositionEvent<HTMLDivElement>) {
    if (event.target !== ref.current || rollbackRef.current) return
    remember()
    rollbackRef.current = observeComposition(ref.current!)
    ime.setState({ active: true })
  }

  function onCompositionEnd(event: CompositionEvent<HTMLDivElement>) {
    if (!rollbackRef.current) return
    rollbackRef.current()
    rollbackRef.current = null
    const state = history.getState()
    const side = confirmAfterImeRef.current
    confirmAfterImeRef.current = null
    if (event.data) {
      edit({ ...bounds(state.present), text: event.data })
      if (side) confirm(side)
    } else restoreSelection(ref.current!, state.present)
    const { afterCommit } = ime.getState()
    ime.setState({ active: false, afterCommit: undefined })
    afterCommit?.()
  }

  function onClipboard(event: ClipboardEvent<HTMLDivElement>) {
    // Chromium can dispatch copy on the element containing the selection start.
    if (rollbackRef.current || (event.target as Element).closest('input,textarea')) return
    event.preventDefault()
    remember()
    const snapshot = history.getState().present
    const { from, to } = bounds(snapshot)
    if (event.type === 'paste') {
      const text = event.clipboardData.getData('text/plain')
      if (text) edit({ from, to, text })
    } else if (from !== to) {
      const source = snapshot.paragraphs.map(row => row.text).join('\n')
      event.clipboardData.setData('text/plain', source.slice(from, to))
      if (event.type === 'cut') edit({ from, to, text: '' })
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== ref.current) return
    const { key, shiftKey } = event
    const shortcut = (event.ctrlKey || event.metaKey) && !event.altKey
    if (shortcut && key === 'Enter') {
      event.preventDefault()
      const side = shiftKey ? 'after' : 'before'
      if (rollbackRef.current) confirmAfterImeRef.current = side
      else {
        remember()
        confirm(side)
      }
      return
    }
    if (rollbackRef.current || event.nativeEvent.isComposing || event.keyCode === 229) return
    remember()
    const state = history.getState()
    const letter = key.toLowerCase()
    if (key === 'Escape') {
      event.preventDefault()
      toolbarRef.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
    } else if (shortcut && (letter === 'z' || letter === 'y')) {
      event.preventDefault()
      nativeSelectionRef.current = false
      move(shiftKey || letter === 'y' ? 'redo' : 'undo')
    } else if (shortcut && letter === 'a') {
      event.preventDefault()
      nativeSelectionRef.current = false
      history.setState(select(state, selectionAt(state.present.paragraphs, 0, Infinity)))
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey &&
      (key === 'Enter' || key === ' ' || (key === 'Tab' && !shiftKey))) {
      event.preventDefault()
      insert(key === 'Enter' ? '\n' : key === 'Tab' ? '\t' : ' ')
    } else if (key === 'ArrowRight' || key === 'ArrowLeft') {
      event.preventDefault()
      nativeSelectionRef.current = false
      history.setState(select(state, navigate(state.present, key === 'ArrowLeft' ? -1 : 1, shiftKey)))
    } else if (key === 'Backspace' || key === 'Delete') {
      event.preventDefault()
      edit(deletion(state.present, key === 'Backspace' ? -1 : 1))
    }
  }

  const bindings = {
    onKeyDown, onCompositionStart, onCompositionEnd,
    onCopy: onClipboard, onCut: onClipboard, onPaste: onClipboard,
  }
  return { ref, snapshot, bindings, nativeSelectionRef }
}
