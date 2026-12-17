export type Mark = 'tag' | 'mention' | 'time'
export type Formatter = (word: string) => Mark | undefined

export const demoFormat: Formatter = word => {
  if (/^#[\p{L}\p{N}_-]+$/u.test(word)) return 'tag'
  if (/^@[\p{L}\p{N}_-]+$/u.test(word)) return 'mention'
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(word)) return 'time'
}
