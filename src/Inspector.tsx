import { useState, useEffect } from 'react'
import { Check, Copy, Database, Sparkles } from 'lucide-react'
import { useMinformStore, type MiKey } from './MinformStore'
import { messageId } from './MiCtxList'

function syntax(line: string) {
  const parts = line.split(/("(?:\\.|[^"\\])*"|\d+)/g)
  let offset = 0
  return parts.map((part, i) => {
    offset += part.length
    if (i % 2 === 0) return part
    const name = parts[i + 1].startsWith(':') ? 'key' : part.startsWith('"') ? 'string' : 'number'
    return <span key={offset} className={name}>{part}</span>
  })
}

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState('')
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(''), 1800)
    return () => clearTimeout(timer)
  }, [result])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setResult('복사됨')
    } catch {
      setResult('복사 실패')
    }
  }
  return <button type="button" title="JSON 복사" aria-label="JSON 복사" className="copy" onClick={copy}>
    <span role="status">{result}</span>{result === '복사됨' ? <Check /> : <Copy />}
  </button>
}

export function Inspector({ selected }: { selected: MiKey }) {
  const item = useMinformStore(state => state.items[selected])
  if (!item) return null
  const { id, data } = item.CodeMessage
  const lines = [
    '{',
    '  "CodeMessage": {',
    `    "id": ${id},`,
    '    "data": [',
    ...data.map((row, i) => '      [' + row.map(word => JSON.stringify(word)).join(', ') + ']' +
      (i < data.length - 1 ? ',' : '')),
    '    ]',
    '  }',
    '}',
  ]
  let offset = 0
  return <aside id="inspector">
    <div className="section-top">
      <h2>스토어 미리보기</h2>
      <span className="live"><i />Zustand</span>
    </div>
    <section className="code-panel" aria-label="저장된 메시지">
      <div className="code-header">
        <Database />MinformStore<span className="slash">/</span>
        <span>MiCtx {messageId(selected)}</span>
        <CopyButton text={lines.join('\n')} />
      </div>
      <pre tabIndex={0}><code>{lines.map((line, i) => {
        offset += line.length
        return <span key={offset} className="code-line" data-line={i + 1}>{syntax(line)}{'\n'}</span>
      })}</code></pre>
    </section>
    <section className="panel format-guide">
      <h3><Sparkles />자동 서식 가이드</h3>
      <dl>
        <div><dt><span className="mark normal">회의록</span></dt><dd>숫자가 없는 일반 단어</dd></div>
        <div><dt><span className="mark special">#회의2</span></dt><dd>* 또는 #으로 시작하면 우선 적용</dd></div>
        <div><dt><span className="mark numeric">A10</span></dt><dd>숫자가 포함된 단어</dd></div>
      </dl>
      <p><kbd>Space</kbd>, <kbd>Enter</kbd>, <kbd>Tab</kbd>으로 서식을 적용합니다.</p>
    </section>
  </aside>
}
