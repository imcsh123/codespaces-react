export type Mark = 'normal' | 'special' | 'numeric'
export type Formatter = (word: string) => Mark

export const formatWord: Formatter = word => {
  if (word.startsWith('*') || word.startsWith('#')) return 'special'
  if (/\p{Nd}/u.test(word)) return 'numeric'
  return 'normal'
}
