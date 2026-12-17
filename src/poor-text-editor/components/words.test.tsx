import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom'
import { MessageView, type WordComponentProps } from '../index'

it('renders injected read-only divs, default words, distinct IDs and empty lines', () => {
  const clicked = vi.fn()
  function Special({ word, readOnly }: WordComponentProps) {
    return <div onClick={clicked}>{readOnly && '읽기 '}{word.text}</div>
  }
  const { container } = render(<MessageView data={[['#1', '가', '#1', '10'], []]}
    wordComponents={{ special: Special }} />)
  const items = screen.getAllByText('읽기 #1')
  expect(items).toHaveLength(2)
  expect(items[0].parentElement?.dataset.node).not.toBe(items[1].parentElement?.dataset.node)
  fireEvent.click(items[1])
  expect(clicked).toHaveBeenCalledOnce()
  expect(screen.getByText('가')).toHaveClass('normal')
  expect(screen.getByText('10')).toHaveClass('numeric')
  expect(container.querySelectorAll('.text-line br')).toHaveLength(1)
})
