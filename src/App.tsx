import { useEffect, useRef, useState } from 'react'
import { Keyboard, Plus, RotateCcw, X } from 'lucide-react'
import { useMinformStore } from './MinformStore'
import { mockMessages } from './fixtures'
import { MiCtxList } from './MiCtxList'
import { Inspector } from './Inspector'
import './App.css'

type DialogType = 'shortcuts' | 'reset' | 'add'
const dialogTitles = { shortcuts: '키보드 단축키', reset: '테스트 데이터 초기화', add: '메시지 추가' }
const shortcuts = [
  ['실행 취소', 'Ctrl / ⌘', 'Z'],
  ['다시 실행', 'Ctrl / ⌘', 'Shift', 'Z'],
  ['다시 실행 (Windows)', 'Ctrl', 'Y'],
  ['새 문단', 'Enter'],
  ['자동 서식 적용', 'Space / Enter / Tab'],
  ['서식 확정 후 단어 앞으로', 'Ctrl / ⌘', 'Enter'],
  ['서식 확정 후 단어 뒤로', 'Ctrl / ⌘', 'Shift', 'Enter'],
  ['탭 삽입', 'Tab'],
  ['단어 선택', '클릭'],
  ['단어 편집', '더블클릭'],
  ['선택한 단어 삭제', 'Delete'],
  ['편집 도구로 이동', 'Esc'],
]

function Dialog({ type, close, confirm }: {
  type: DialogType, close: () => void, confirm: (title: string) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState('')
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={close}
    onClick={event => { if (event.target === ref.current) close() }}>
    <form onSubmit={event => {
      event.preventDefault()
      confirm(title.trim())
    }}>
      <div className="dialog-top">
        <h2 id="dialog-title">{dialogTitles[type]}</h2>
        <button type="button" className="icon-button" aria-label="닫기" onClick={close}><X /></button>
      </div>
      {type === 'shortcuts' && <dl>{shortcuts.map(([label, ...keys]) =>
        <div key={label}><dt>{label}</dt><dd>{keys.map(key => <kbd key={key}>{key}</kbd>)}</dd></div>
      )}</dl>}
      {type === 'reset' && <p>모든 변경 사항과 편집 중인 초안이 사라지고 처음 예시 메시지 3개로 돌아갑니다.</p>}
      {type === 'add' && <label>메시지 제목
        <input required maxLength={40} value={title} onChange={event => setTitle(event.target.value)}
          placeholder="제목을 입력하세요" />
      </label>}
      {type !== 'shortcuts' && <div className="dialog-actions">
        <button type="button" className="secondary" onClick={close}>취소</button>
        <button className="primary" disabled={type === 'add' && !title.trim()}>{type === 'add' ? '추가' : '초기화'}</button>
      </div>}
    </form>
  </dialog>
}

function ListHeading({ add }: { add: () => void }) {
  const count = useMinformStore(state => state.order.length)
  return <div className="section-top">
    <h2>메시지 목록<span className="count">{count}</span></h2>
    <button type="button" className="primary add" onClick={add}><Plus />메시지 추가</button>
  </div>
}

// The mock query is synchronous and shared by all renders of this playground.
useMinformStore.getState().hydrate(mockMessages())

export default function App() {
  const [dialog, setDialog] = useState<DialogType | null>(null)
  const [selected, setSelected] = useState(() => useMinformStore.getState().order[0])
  const [generation, setGeneration] = useState(0)

  function confirm(title: string) {
    const store = useMinformStore.getState()
    if (dialog === 'reset') {
      store.hydrate(mockMessages())
      setGeneration(value => value + 1)
      setSelected(useMinformStore.getState().order[0])
    } else if (dialog === 'add') {
      setSelected(store.addMessage(title))
    }
    setDialog(null)
  }

  return <>
    <header className="app-header">
      <div className="container nav">
        <h1><img src="/editor.svg" alt="" width="36" height="36" />PoorTextEditor</h1>
        <span className="brand-label">Playground</span>
        <nav>
          <button type="button" onClick={() => setDialog('shortcuts')}><Keyboard />단축키</button>
          <span className="divider" />
          <button type="button" onClick={() => setDialog('reset')}><RotateCcw />초기화</button>
        </nav>
      </div>
    </header>
    <main className="container layout">
      <section>
        <ListHeading add={() => setDialog('add')} />
        <MiCtxList key={generation} selected={selected} onSelect={setSelected} />
      </section>
      <Inspector selected={selected} />
    </main>
    {dialog && <Dialog type={dialog} close={() => setDialog(null)} confirm={confirm} />}
  </>
}
