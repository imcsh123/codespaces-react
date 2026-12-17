import { useStore } from 'zustand'
import { Check, Redo2, Undo2 } from 'lucide-react'
import { EditorProvider, useSession } from '../store/EditorProvider'
import { serialize } from '../core/codec'
import { EditableRoot } from './EditableRoot'
import type { WordComponents } from './WordRenderer'

export interface PoorTextEditorProps {
  initialData: string[][]
  onApply: (data: string[][]) => void
  onCancel: () => void
  wordComponents?: WordComponents
}

function Toolbar({ onApply, onCancel }: Pick<PoorTextEditorProps, 'onApply' | 'onCancel'>) {
  const { history, toolbarRef, ime, move } = useSession()
  const undo = useStore(history, state => state.past.length > 0)
  const redo = useStore(history, state => state.future.length > 0)
  const composing = useStore(ime, state => state.active)

  function apply() {
    const submit = () => onApply(serialize(history.getState().present.paragraphs))
    if (ime.getState().active) ime.setState({ afterCommit: submit })
    else submit()
  }

  return <div className="editor-actions" ref={toolbarRef}>
    <button type="button" className="icon-button" title="실행 취소 (Ctrl/⌘ Z)" aria-label="실행 취소"
      disabled={!undo || composing} onClick={() => move('undo')}><Undo2 /></button>
    <button type="button" className="icon-button" title="다시 실행 (Ctrl/⌘ Shift Z)" aria-label="다시 실행"
      disabled={!redo || composing} onClick={() => move('redo')}><Redo2 /></button>
    <button type="button" className="secondary cancel" onClick={onCancel}>취소</button>
    <button type="button" className="primary" onClick={apply}><Check />적용</button>
  </div>
}

export function PoorTextEditor({ initialData, wordComponents, ...actions }: PoorTextEditorProps) {
  return <EditorProvider data={initialData}>
    <div className="poor-editor">
      <EditableRoot wordComponents={wordComponents} />
      <Toolbar {...actions} />
    </div>
  </EditorProvider>
}
