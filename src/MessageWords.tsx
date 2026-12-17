import { Clock3, Hash, X } from 'lucide-react'
import type { WordComponents, WordComponentProps } from './poor-text-editor'

function SpecialWord({ word, onDelete, readOnly }: WordComponentProps) {
  return <div className="mark special">
    {word.text}
    {!readOnly && <button type="button" className="remove-word" aria-label={`${word.text} 삭제`}
      onClick={onDelete}><X /></button>}
  </div>
}

function NumericWord({ word }: WordComponentProps) {
  const Icon = /^\d{1,2}:\d{2}$/.test(word.text) ? Clock3 : Hash
  return <div className="mark numeric"><Icon aria-hidden />{word.text}</div>
}

export const messageWords: WordComponents = { special: SpecialWord, numeric: NumericWord }
