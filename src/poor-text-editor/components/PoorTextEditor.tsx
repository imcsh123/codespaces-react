import { useRef } from 'react'
import { useStore } from 'zustand'
import { Check, Redo2, Undo2 } from 'lucide-react'
import { EditorProvider, useSession } from '../store/EditorProvider'
import { FormattedParagraph } from './FormattedText'
import { useEditorInput } from '../hooks/useEditorInput'
import './editor.css'

export interface PoorTextEditorProps {
  initialData: string[][]
  onApply: (data: string[][]) => void
  onCancel: () => void
}

function Editor({ onApply, onCancel }: Omit<PoorTextEditorProps, 'initialData'>) {
  const { history } = useSession()
  const rows = useStore(history, state => state.present.paragraphs)
  const undo = useStore(history, state => state.past.length > 0)
  const redo = useStore(history, state => state.future.length > 0)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const { bindings, composition, move, apply } = useEditorInput(onApply, () => {
    toolbarRef.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()
  })

  return <div className="poor-editor">
    <div className={`editing-area${composition !== null ? ' composing' : ''}`}>
      <div aria-hidden="true" className="mirror">
        {composition !== null ? composition + '\u200b' :
          rows.map(row => <FormattedParagraph key={row.id} row={row} />)}
      </div>
      <textarea {...bindings} aria-label="메시지 본문" aria-description="Esc 키로 편집 도구로 이동합니다."
        placeholder="메시지를 입력하세요" spellCheck={false} />
    </div>
    <div className="editor-actions" ref={toolbarRef}>
      <button type="button" className="icon-button" title="실행 취소 (Ctrl/⌘ Z)" aria-label="실행 취소"
        disabled={!undo || composition !== null} onClick={() => move('undo')}><Undo2 /></button>
      <button type="button" className="icon-button" title="다시 실행 (Ctrl/⌘ Shift Z)" aria-label="다시 실행"
        disabled={!redo || composition !== null} onClick={() => move('redo')}><Redo2 /></button>
      <button type="button" className="secondary cancel" onClick={onCancel}>취소</button>
      <button type="button" className="primary" onClick={apply}><Check />적용</button>
    </div>
  </div>
}

export function PoorTextEditor({ initialData, ...actions }: PoorTextEditorProps) {
  return <EditorProvider data={initialData}><Editor {...actions} /></EditorProvider>
}
