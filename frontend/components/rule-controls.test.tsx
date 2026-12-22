import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { NumberChoice } from '@/components/rule-controls'

const onChange = vi.fn()

function Rule({ start = 10, max = 500 }: { start?: number; max?: number }) {
  const [value, setValue] = useState(start)
  return (
    <NumberChoice
      label="Clock"
      value={value}
      max={max}
      min={5}
      choices={[
        { value: 10, label: '10' },
        { value: 20, label: '20' },
      ]}
      onChange={(next) => {
        onChange(next)
        setValue(next)
      }}
    />
  )
}

const other = () => userEvent.click(screen.getByRole('button', { name: /other/i }))
const box = () => screen.getByLabelText<HTMLInputElement>('Clock, exact value')

describe('a number with a way out', () => {
  it('changes nothing by opening', async () => {
    onChange.mockClear()
    render(<Rule />)
    await other()
    expect(box().value).toBe('10')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('lets 200 be typed through the 20 that is one of the choices', async () => {
    render(<Rule />)
    await other()
    await userEvent.clear(box())
    await userEvent.type(box(), '200')
    expect(box().value).toBe('200')
    expect(onChange).toHaveBeenLastCalledWith(200)
  })

  it('never commits an empty box, and goes back to the rule in force', async () => {
    onChange.mockClear()
    render(<Rule />)
    await other()
    await userEvent.clear(box())
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.tab()
    expect(box().value).toBe('10')
  })

  it('stops at the ceiling', async () => {
    render(<Rule />)
    await other()
    await userEvent.clear(box())
    await userEvent.type(box(), '9999')
    expect(onChange).toHaveBeenLastCalledWith(500)
  })
})
