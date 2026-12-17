import { create } from 'zustand'

export interface CodeMessage {
  id: number
  data: string[][]
}

export interface MiCtx {
  title: string
  CodeMessage: CodeMessage
}

export type MiKey = number

interface MinformState {
  order: MiKey[]
  items: Record<MiKey, MiCtx>
  hydrate: (items: MiCtx[]) => void
  addMessage: (title: string) => MiKey
  applyMessage: (key: MiKey, data: string[][], expected: CodeMessage) => boolean
}

export function mergeMessage(current: MiCtx, data: string[][]): MiCtx {
  return { ...current, CodeMessage: { ...current.CodeMessage, data } }
}

export const useMinformStore = create<MinformState>((set, get) => ({
  order: [],
  items: {},
  hydrate(items) {
    set({
      order: items.map(item => item.CodeMessage.id),
      items: Object.fromEntries(items.map(item => [item.CodeMessage.id, item])),
    })
  },
  addMessage(title) {
    const { items, order } = get()
    const id = Math.max(0, ...order) + 1
    const item = { title, CodeMessage: { id, data: [[]] } }
    set({ items: { ...items, [id]: item }, order: [id, ...order] })
    return id
  },
  applyMessage(key, data, expected) {
    const { items } = get()
    const current = items[key]
    // Immutable message identity is the version for this in-memory store.
    if (current?.CodeMessage !== expected) return false
    set({ items: { ...items, [key]: mergeMessage(current, data) } })
    return true
  },
}))
