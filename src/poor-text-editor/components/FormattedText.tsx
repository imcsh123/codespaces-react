import { memo, type ReactNode, useMemo } from 'react'
import { openDraft } from '../core/codec'
import { tokenize } from '../core/tokenize'
import type { Paragraph } from '../core/types'

export const FormattedParagraph = memo(function FormattedParagraph({ row }: { row: Paragraph }) {
  const parts: ReactNode[] = []
  let offset = 0
  for (const { from, to, mark } of tokenize(row)) {
    if (!mark) continue
    parts.push(row.text.slice(offset, from))
    parts.push(<span key={from} className={`mark ${mark}`}>{row.text.slice(from, to)}</span>)
    offset = to
  }
  return <div className="text-line">{parts}{row.text.slice(offset) || (!row.text && <br />)}</div>
})

export function MessageView({ data }: { data: string[][] }) {
  const rows = useMemo(() => {
    let id = 0
    return openDraft(data, () => String(++id))
  }, [data])
  return <div className="message-view">
    {rows.map(row => <FormattedParagraph key={row.id} row={row} />)}
  </div>
}
