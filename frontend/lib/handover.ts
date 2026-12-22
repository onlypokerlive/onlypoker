export type HandoverState =
  | { kind: 'finishing'; label: string }
  | { kind: 'host'; label: string }
  | { kind: 'guest'; label: string }

/**
 * The single truthful primary state between hands, with final-hand priority.
 *
 * `nightOver` and not `lastHand`: called between hands, the last hand is still
 * to be dealt, and saying "finishing" there took the deal button away from the
 * one person who needed it.
 */
export function handoverState({
  nightOver,
  waitingForRebuy = false,
  revealing = false,
  telling = false,
  isHost,
  paused,
  autoDealIn,
}: {
  nightOver: boolean
  /** One player left, and somebody who busted can still come back. */
  waitingForRebuy?: boolean
  /** The board is still being dealt out over an all-in. */
  revealing?: boolean
  /** The hands are still turning over, or the winning five not yet picked out. */
  telling?: boolean
  isHost: boolean
  paused: boolean
  autoDealIn: number | null
}): HandoverState {
  // Before anything else, because everything else is the answer: heads-up,
  // "finishing the night" over an empty board says who is about to lose.
  if (revealing) return { kind: 'finishing', label: 'Running it out…' }
  if (telling) return { kind: 'finishing', label: 'Showing the hands…' }
  if (nightOver) return { kind: 'finishing', label: 'Finishing the night…' }
  if (waitingForRebuy) {
    return { kind: 'finishing', label: 'Waiting for somebody to buy back in…' }
  }
  if (isHost) {
    return {
      kind: 'host',
      label:
        autoDealIn != null && !paused
          ? `Deal now · ${Math.ceil(autoDealIn)}s`
          : 'Deal next hand',
    }
  }
  return {
    kind: 'guest',
    label: paused
      ? 'The host stopped the table…'
      : autoDealIn != null
        ? `Next hand in ${Math.ceil(autoDealIn)}s`
        : 'Dealing the next hand…',
  }
}
