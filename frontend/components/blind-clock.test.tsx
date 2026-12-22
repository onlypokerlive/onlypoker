import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BlindClock } from '@/components/blind-clock'
import { gameView } from '@/lib/test-fixtures'

const level = {
  number: 1,
  smallBlind: 5,
  bigBlind: 10,
  durationSec: 600,
  secondsLeft: 300,
  isLast: false,
  pending: null,
  next: null,
} as never

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the blind clock', () => {
  const at = (paused: boolean) =>
    render(<BlindClock view={gameView({ level, paused, levelEndsAtMs: Date.now() + 300_000 })} />)

  it('runs while the table does', () => {
    at(false)
    act(() => void vi.advanceTimersByTime(3000))
    expect(screen.getByText('4:57')).toBeInTheDocument()
  })

  it('stands still while the table is stopped', () => {
    at(true)
    act(() => void vi.advanceTimersByTime(3000))
    expect(screen.getByText('5:00')).toBeInTheDocument()
  })
})
