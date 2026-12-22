import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { HistoryRecorder } from '@/components/history-recorder'
import { gameView, session } from '@/lib/test-fixtures'

const auth = vi.hoisted(() => ({ user: { id: 'u1' } as object | null, signIn: vi.fn() }))
vi.mock('@/components/auth-provider', () => ({
  useAuth: () => ({ user: auth.user, loading: false, signInWithGoogle: auth.signIn }),
}))

const post = vi.fn()
const filed = () => post.mock.calls.map(([, init]) => JSON.parse(init.body).roomId)
const over = (tournamentNumber = 1) =>
  gameView({
    phase: 'finished',
    tournamentNumber,
    standings: [{ place: 1, playerId: 'me', name: 'You', chips: 2000 }],
  })

beforeEach(() => {
  auth.user = { id: 'u1' }
  post.mockReset().mockResolvedValue({ ok: true })
  vi.stubGlobal('fetch', post)
})

describe('saving the night', () => {
  it('files the second tournament of a room as its own game', async () => {
    const { rerender } = render(<HistoryRecorder view={over(1)} session={session} />)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    rerender(<HistoryRecorder view={over(2)} session={session} />)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
    expect(filed()).toEqual(['ABC123', 'ABC123:2'])
  })

  it('saves each one once, however often the table polls', async () => {
    const { rerender } = render(<HistoryRecorder view={over()} session={session} />)
    rerender(<HistoryRecorder view={over()} session={session} />)
    rerender(<HistoryRecorder view={over()} session={session} />)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  })

  it('can be tried again after failing', async () => {
    post.mockResolvedValueOnce({ ok: false })
    render(<HistoryRecorder view={over()} session={session} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2))
  })

  it('brings a guest back to this table after signing in', async () => {
    auth.user = null
    render(<HistoryRecorder view={over()} session={session} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(auth.signIn).toHaveBeenCalledWith('/room/ABC123')
  })
})
