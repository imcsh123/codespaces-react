import { createContext, useContext, useState, type ReactNode } from 'react'
import { createStore } from 'zustand/vanilla'
import { openDraft } from '../core/codec'
import { initialHistory, type EditHistory } from '../core/history'
import { selectionAt } from '../core/selection'

function createSession(data: string[][]) {
  let id = 0
  const nextId = () => String(++id)
  const paragraphs = openDraft(data, nextId)
  const initialText = paragraphs.map(row => row.text).join('\n')
  const selection = selectionAt(paragraphs, initialText.length)
  const history = createStore<EditHistory>(() => initialHistory({ paragraphs, selection }))
  return { initialText, nextId, history }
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
