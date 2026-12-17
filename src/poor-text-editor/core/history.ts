import type { EditorSelection, Snapshot } from './types'
import { sameSelection } from './selection'

export interface EditHistory {
  past: readonly Snapshot[]
  present: Snapshot
  future: readonly Snapshot[]
  typing: boolean
}

export function initialHistory(present: Snapshot): EditHistory {
  return { past: [], present, future: [], typing: false }
}

export function select(history: EditHistory, selection: EditorSelection): EditHistory {
  if (sameSelection(history.present.selection, selection)) return history
  return { ...history, present: { ...history.present, selection }, typing: false }
}

export function commit(history: EditHistory, present: Snapshot, typing = false): EditHistory {
  return {
    past: typing && history.typing ? history.past : [...history.past, history.present],
    present, future: [], typing,
  }
}

export function travel(history: EditHistory, direction: 'undo' | 'redo'): EditHistory {
  const source = direction === 'undo' ? 'past' : 'future'
  const destination = direction === 'undo' ? 'future' : 'past'
  const present = history[source].at(-1)
  if (!present) return history
  return {
    present,
    past: history.past,
    future: history.future,
    [source]: history[source].slice(0, -1),
    [destination]: [...history[destination], history.present],
    typing: false,
  }
}
