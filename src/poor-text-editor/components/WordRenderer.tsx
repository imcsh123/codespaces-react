import { memo, type ComponentType } from 'react'
import type { CaretSide, WordNode } from '../core/types'

export interface WordActions {
  onEdit: () => void
  onDelete: () => void
  onChange: (text: string) => void
}

export interface WordComponentProps extends WordActions {
  word: WordNode
  isSelected: boolean
  readOnly: boolean
}

export type WordComponents = Partial<Record<WordNode['wordType'], ComponentType<WordComponentProps>>>

function DefaultWord({ word }: WordComponentProps) {
  return <div className={`mark ${word.wordType}`}>{word.text}</div>
}

const inert: WordActions = { onEdit() {}, onDelete() {}, onChange() {} }

interface Props {
  word: WordNode
  components?: WordComponents
  selected?: boolean
  caretSide?: CaretSide
  actions?: WordActions
}

export const WordRenderer = memo(function WordRenderer({ word, components, selected = false, caretSide, actions }: Props) {
  const Component = components?.[word.wordType] ?? DefaultWord
  return <div className={`word-wrapper${selected ? ' word-selected' : ''}`} data-caret-adjacent={caretSide}
    data-node={word.id} data-word={word.wordType} contentEditable={false}>
    <Component word={word} isSelected={selected} readOnly={!actions} {...(actions ?? inert)} />
  </div>
})
