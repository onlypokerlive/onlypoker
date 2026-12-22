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
    // The poll has not landed yet, so what this phone holds is still the old
    // table: only asking again can find out what the rules are now.
    const newer = lobby()
    vi.spyOn(pokerApi, 'getState').mockResolvedValue({
      ...newer,
      room: { ...newer.room, name: 'Renamed table', rulesVersion: 4 },
    } as never)
    render(sheet())
    await userEvent.click(screen.getByRole('button', { name: /save/i }))
    await waitFor(() => expect(screen.getByDisplayValue('Renamed table')).toBeInTheDocument())
  })
})
