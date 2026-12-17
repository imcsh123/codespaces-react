import { memo, useCallback, useMemo } from 'react'
import { useWordPointer } from '../hooks/useWordPointer'
import { useEditorInput } from '../hooks/useEditorInput'
import { useSession } from '../store/EditorProvider'
import { activate, bounds, changeWord, selectWord } from '../core/commands'
import { replaceRange } from '../core/editorReducer'
import { commit } from '../core/history'
import { ranges } from '../core/wordNode'
import type { CaretSide, WordNode } from '../core/types'
import { WordRenderer, type WordComponents } from './WordRenderer'
import './editor.css'

type WordCommand = (id: string, action: 'select' | 'edit' | 'delete' | 'change', text?: string) => void

const Word = memo(function Word({ word, components, selected, caretSide, command }: {
  word: WordNode, components?: WordComponents, selected: boolean, caretSide?: CaretSide, command: WordCommand
}) {
  const actions = useMemo(() => ({
    onEdit: () => command(word.id, 'edit'),
    onDelete: () => command(word.id, 'delete'),
    onChange: (text: string) => command(word.id, 'change', text),
  }), [command, word.id])
  return <WordRenderer word={word} components={components} actions={actions}
    selected={selected} caretSide={caretSide} />
})

export function EditableRoot({ wordComponents }: { wordComponents?: WordComponents }) {
  const { ref, snapshot, bindings, nativeSelectionRef } = useEditorInput()
  const { history, nextId } = useSession()
  const { from, to } = bounds(snapshot)
  const caret = from === to ? snapshot.selection.focus : null

  const command = useCallback<WordCommand>((id, action, text = '') => {
    nativeSelectionRef.current = false
    const state = history.getState()
    const present = selectWord(state.present.paragraphs, id, action === 'edit')
    if (action === 'delete' || action === 'change') {
      if (text && !/[ \t\r\n]/.test(text)) {
        history.setState(commit(state, changeWord(present.paragraphs, id, text)))
      } else {
        const next = replaceRange(present.paragraphs, { ...bounds(present), text }, nextId)
        history.setState(commit(state, { ...next, paragraphs: activate(next.paragraphs) }))
      }
    } else {
      history.setState({ present, typing: false })
    }
    ref.current?.focus()
  }, [history, nextId, ref, nativeSelectionRef])

  const pointer = useWordPointer(command)

  const starts = [0]
  for (const row of snapshot.paragraphs) starts.push(starts[starts.length - 1] + row.text.length + 1)
  return <div ref={ref} className="editing-area" contentEditable suppressContentEditableWarning
    spellCheck={false} role="textbox" aria-multiline="true" aria-label="메시지 본문"
    {...bindings} {...pointer}>
    {snapshot.paragraphs.map((row, index) => {
      const base = starts[index]
      const caretOffset = caret?.paragraphId === row.id ? caret.offset : null
      const first = row.children[0]
      const last = row.children.at(-1)
      return <div key={row.id} className="text-line" data-row={row.id}>
        {(!first || first.kind === 'word' && first.status === 'confirmed') &&
          <span data-edge="start">{'\u200b'}</span>}
        {ranges(row).map(({ node, from: start, to: end }) => {
          if (node.kind === 'word' && node.status === 'confirmed') {
            return <Word key={node.id} word={node} components={wordComponents} command={command}
              selected={from <= base + start && to >= base + end}
              caretSide={caretOffset === start ? 'before' : caretOffset === end ? 'after' : undefined} />
          }
          return <span key={node.id} data-node={node.id} data-text={node.kind}>{node.text}</span>
        })}
        {last?.kind === 'word' && last.status === 'confirmed' &&
          <span data-edge="end">{'\u200b'}</span>}
      </div>
    })}
  </div>
}
