import { useMemo } from 'react'
import { openDraft } from '../core/codec'
import { WordRenderer, type WordComponents } from './WordRenderer'

export function MessageView({ data, wordComponents }: { data: string[][], wordComponents?: WordComponents }) {
  const rows = useMemo(() => {
    let id = 0
    return openDraft(data, () => String(++id))
  }, [data])
  return <div className="message-view">
    {rows.map(row => <div key={row.id} className="text-line">
      {!row.children.length && <br />}
      {row.children.map(node => node.kind === 'word'
        ? <WordRenderer key={node.id} word={node} components={wordComponents} />
        : node.text)}
    </div>)}
  </div>
}
