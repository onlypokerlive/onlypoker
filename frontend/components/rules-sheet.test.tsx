import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RulesSheet } from '@/components/rules-sheet'
import { ApiError, pokerApi } from '@/lib/poker-api'
import { gameView, player, session } from '@/lib/test-fixtures'

const host = player({ id: 'me', name: 'Alex', isYou: true, isHost: true })
const lobby = (overrides = {}) =>
  gameView({ phase: 'lobby', isHost: true, you: host, players: [host], ...overrides })

const sheet = (view = lobby()) => (
  // A new function every render, which is what the lobby hands it on each poll.
  <RulesSheet view={view} roomId="ABC123" session={session} open onClose={() => {}} onSaved={() => {}} />
)

beforeEach(() => vi.restoreAllMocks())

describe('editing the rules while the table keeps polling', () => {
  it('leaves the focus where the host put it', () => {
    const { rerender } = render(sheet())
    const name = screen.getByDisplayValue('Test table')
    name.focus()
    rerender(sheet(lobby()))
    expect(name).toHaveFocus()
  })

  it('picks up the newer rules when somebody else saved first', async () => {
    vi.spyOn(pokerApi, 'setRules').mockRejectedValue(
      new ApiError('Somebody else changed the rules.', 409),
    )
    vi.spyOn(pokerApi, 'getState').mockRejectedValue(new Error('offline'))
    const { rerender } = render(sheet())
    rerender(sheet(lobby({ roomName: 'Renamed table', room: { rulesVersion: 4 } })))
    await userEvent.click(screen.getByRole('button', { name: /save/i }))
    await waitFor(() => expect(screen.getByDisplayValue('Renamed table')).toBeInTheDocument())
  })
})
