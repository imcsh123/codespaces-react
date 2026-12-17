import { createContext, createRef, useContext, useState, type ReactNode } from 'react'
import { createStore } from 'zustand/vanilla'
import { openDraft } from '../core/codec'
import { initialHistory, travel, type EditHistory } from '../core/history'
import { selectionAt } from '../core/selection'

function createSession(data: string[][]) {
  let id = 0
  const nextId = () => String(++id)
  const paragraphs = openDraft(data, nextId)
  const selection = selectionAt(paragraphs, Infinity)
  const history = createStore<EditHistory>(() => initialHistory({ paragraphs, selection }))
  const ime = createStore<{ active: boolean, afterCommit?: () => void }>(() => ({ active: false }))
  const rootRef = createRef<HTMLDivElement>()
  const toolbarRef = createRef<HTMLDivElement>()
  function move(direction: 'undo' | 'redo') {
    if (ime.getState().active) return
    rootRef.current?.focus({ preventScroll: true })
    history.setState(state => travel(state, direction))
  }
  return { nextId, history, ime, rootRef, toolbarRef, move }
}

const SessionContext = createContext<ReturnType<typeof createSession> | null>(null)

export function EditorProvider({ data, children }: { data: string[][], children: ReactNode }) {
  const [session] = useState(() => createSession(data))
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('Missing EditorProvider')
  return session
}
