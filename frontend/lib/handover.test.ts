import { describe, expect, it } from 'vitest'

import { handoverState } from '@/lib/handover'

describe('handover state', () => {
  it('never offers another deal after the actual final hand', () => {
    expect(
      handoverState({ nightOver: true, isHost: true, paused: false, autoDealIn: 7 }),
    ).toEqual({ kind: 'finishing', label: 'Finishing the night…' })
    expect(
      handoverState({ nightOver: true, isHost: false, paused: false, autoDealIn: 7 }),
    ).toEqual({ kind: 'finishing', label: 'Finishing the night…' })
  })

  it('keeps normal between-hand controls and waiting copy', () => {
    expect(
      handoverState({ nightOver: false, isHost: true, paused: false, autoDealIn: 7.2 }),
    ).toEqual({ kind: 'host', label: 'Deal now · 8s' })
    expect(
      handoverState({ nightOver: false, isHost: false, paused: true, autoDealIn: null }),
    ).toEqual({ kind: 'guest', label: 'The host stopped the table…' })
  })

  it('says it is waiting for somebody, not that a hand is being dealt', () => {
    expect(
      handoverState({
        nightOver: false, waitingForRebuy: true, isHost: true, paused: false, autoDealIn: null,
      }).label,
    ).toBe('Waiting for somebody to buy back in…')
  })

  it('gives nothing away while the hands are still turning over', () => {
    for (const nightOver of [true, false]) {
      expect(
        handoverState({ nightOver, telling: true, isHost: true, paused: false, autoDealIn: 9 }),
      ).toEqual({ kind: 'finishing', label: 'Showing the hands…' })
    }
  })

  it('gives nothing away while the board of an all-in is still being dealt', () => {
    // Heads-up, "finishing the night" over an empty board names the loser.
    const during = (nightOver: boolean, isHost: boolean) =>
      handoverState({ nightOver, revealing: true, isHost, paused: false, autoDealIn: 9 })
    expect(during(true, true)).toEqual(during(false, true))
    expect(during(true, false)).toEqual(during(false, false))
  })
})
