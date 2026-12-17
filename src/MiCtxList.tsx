import { messageWords } from './MessageWords'
import { useState } from 'react'
import { CodeXml, FileText, Megaphone, Pencil, SquareTerminal } from 'lucide-react'
import { useMinformStore, type MiKey, type CodeMessage } from './MinformStore'
import { PoorTextEditor, MessageView } from './poor-text-editor'

export function messageId(key: MiKey) {
  return '#' + String(key).padStart(3, '0')
}

interface ListProps {
  selected: MiKey
  onSelect: (key: MiKey) => void
}

function MiCtxItem({ id, selected, onSelect }: ListProps & { id: MiKey }) {
  const item = useMinformStore(state => state.items[id])
  const [draft, setDraft] = useState<CodeMessage | null>(null)
  const [conflict, setConflict] = useState(false)
  const message = item.CodeMessage
  const empty = message.data.length === 1 && !message.data[0].length
  const active = selected === id
  const Icon = id === 2 ? SquareTerminal : id === 3 ? Megaphone : FileText

  function handleApply(data: string[][]) {
    if (!draft) return
    if (useMinformStore.getState().applyMessage(id, data, draft)) {
      setDraft(null)
      onSelect(id)
    } else {
      setConflict(true)
    }
  }

  return <article className={`message panel${active ? ' selected' : ''}`} aria-labelledby={`title-${id}`}
    onClick={() => onSelect(id)} onFocus={() => onSelect(id)}>
    <div className="message-top">
      <div className={`message-icon tone-${id}`}><Icon /></div>
      <h3 id={`title-${id}`}>{item.title}</h3>
      <span className="message-id">{messageId(id)}</span>
      {draft ? <span className="editing-label">편집 중</span> :
        <button type="button" className="secondary edit" onClick={() => setDraft(message)}>
          <Pencil />수정
        </button>}
    </div>
    {draft ? <>
      <PoorTextEditor wordComponents={messageWords} initialData={draft.data} onApply={handleApply}
        onCancel={() => { setDraft(null); setConflict(false) }} />
      {conflict && <p role="alert">저장된 메시지가 변경되어 적용할 수 없습니다. 초안을 복사한 뒤 취소하고 다시 열어 주세요.</p>}
    </> : <>
      {empty ? <div className="empty">빈 메시지입니다. 수정을 눌러 내용을 입력하세요.</div> :
        <MessageView data={message.data} wordComponents={messageWords} />}
      <div className="message-meta">
        {message.data.length}문단 <span className="dot" />
        {message.data.reduce((sum, row) => sum + row.length, 0)}단어
        <button type="button" className="data-button" aria-pressed={active}
          onClick={() => {
            onSelect(id)
            if (window.matchMedia('(max-width: 850px)').matches) {
              document.getElementById('inspector')?.scrollIntoView({ behavior: 'smooth' })
            }
          }}>
          <CodeXml />데이터 보기
        </button>
      </div>
    </>}
  </article>
}

export function MiCtxList(props: ListProps) {
  const order = useMinformStore(state => state.order)
  return <div className="message-list">
    {order.map(id => <MiCtxItem key={id} id={id} {...props} />)}
  </div>
}
