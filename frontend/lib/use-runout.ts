'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { runoutBeats, runoutDurationMs, runoutPauseSeconds, type RunoutBeat } from '@/lib/runout'
import { revealDurationMs } from '@/lib/showdown'
import type { GameView } from '@/lib/poker-api'

export interface Runout {
  /** The board to draw right now. */
  board: string[]
  /**
   * Every board being dealt, each held to its own street.
   *
   * One after the other, which is how a card room deals them: the first board
   * runs out, the table reacts, and only then does the second come. The row
   * waiting its turn is empty rather than absent — its room was reserved when
   * the second board came into existence, because a middle that grows halfway
   * through a run-out is a middle every seat was placed against a moment ago.
   */
  boards: string[][]
  /**
   * Whether the board is still arriving.
   *
   * True until the last card has *landed*, not until it was inserted — the
   * same 420ms of `card-arrive` that `boardCompleteMs` counts. There is one
   * definition of "the board is done" in this file and this is it, because two
   * of them is how the table announced the winner over a river that was still
   * turning edge-on: the last beat dropped this to false, the felt stopped
   * saying what the last player did and started saying who had won, and the
   * card that decided it was not readable yet.
   */
  revealing: boolean
  /**
   * When the board finishes being dealt, measured from the hand ending — zero
   * on a hand where nothing was ever held back.
   *
   * Published because the showdown is one sequence told by two hooks. The hands
   * turn over first (`use-showdown`), the board is dealt out over them, and only
   * then does the winning hand light up and the pot go out. That last part is
   * timed by the other hook, which has no way of knowing how long the board
   * took — so it is told.
   *
   * **It outlives the reveal, and that is the point.** It said "how long is
   * left" and was dropped to zero the instant the river landed, which put every
   * beat still to come into a past the clock had already gone by: the winning
   * five lit in one frame and the pot left underneath them. The last two
   * seconds of the hand did not exist. It is a fact about the hand that ended —
   * *when the board was complete* — and it stands until the next one is dealt.
   */
  boardCompleteMs: number
}

/**
 * Holds back a board that arrived all at once, and deals it out card by card.
 *
 * When everybody is all-in there is nothing left to decide, so the engine deals
 * the rest of the board and settles the hand in a single step: the most tense
 * moment of the night, over before it registered. Nothing about fixing that
 * needs the server — the client already receives the finished board and just
 * has to refuse to show all of it at once.
 *
 * The hands go face up **first** and the board waits for them. See
 * `RUNOUT_LEAD_IN_MS`: a board dealt out over hole cards nobody has seen is
 * three cards and no stakes.
 */
export function useRunout(view: GameView | null): Runout {
  // How many cards of each board to show, or null once the whole run-out is
  // over and the table is simply looking at what it dealt. One entry per board:
  // while the first is running the second is still at zero.
  const [heldTo, setHeldTo] = useState<number[] | null>(null)
  // And whether the last card is still on its way. Separate from `heldTo`,
  // which has to go to null the moment the whole board may be drawn — holding
  // it open would keep the river off the felt rather than let it arrive.
  const [arriving, setArriving] = useState(false)
  const [duration, setDuration] = useState(0)
  const seenLength = useRef(0)
  const seenHand = useRef(0)
  const started = useRef(false)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])

  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  useEffect(() => clearTimers, [])

  // Before the browser paints, not after: held back a frame late, the whole
  // board was on the felt for the one frame it must never be.
  useLayoutEffect(() => {
    if (!view) return
    const length = view.board.length

    // Arriving at a table that is already on the river is not a run-out. The
    // first view we ever see only sets the baseline.
    if (!started.current) {
      started.current = true
      seenLength.current = length
      seenHand.current = view.handNumber
      return
    }

    // A new hand outranks anything still playing: the table has moved on, and
    // holding a board from the previous hand would be showing a lie.
    if (view.handNumber !== seenHand.current) {
      clearTimers()
      setHeldTo(null)
      setArriving(false)
      setDuration(0)
      seenHand.current = view.handNumber
      seenLength.current = length
      return
    }

    const from = seenLength.current
    seenLength.current = length
    // Only a hand that was shown down has anything to run out. A board that
    // jumped two streets with the hand still going is a phone that was locked
    // for a while: held back, the flop came out card by card on your own turn
    // with the clock running, under a hand your band had already named.
    if (view.phase === 'hand' || !view.wentToShowdown) return
    // How long the hands take to turn over, which is what the first card waits
    // for. Taken from the server's `showOrder` — the same list `use-showdown`
    // times the reveal from, so the two clocks cannot disagree about when the
    // last hand landed face up.
    const handsUpMs = revealDurationMs(view.showOrder?.length ?? 0)
    const boards = Math.max(1, view.boards?.length ?? 1)
    const beats: RunoutBeat[] = runoutBeats(from, length, {
      pauseSeconds: runoutPauseSeconds(
        view.autoDealAtMs,
        view.autoDealSeconds,
        Date.now(),
        view.paused,
      ),
      handsUpMs,
      boards,
      atLeast: 1,
    })
    if (!beats.length) return

    /**
     * Where every board stands at one beat.
     *
     * The boards behind the one being dealt are finished, the one being dealt
     * is at this street, and the ones still to come are empty — not missing.
     * `from` and not zero for the boards behind: a run-out that begins on the
     * turn shares the cards that were already out.
     */
    const at = (beat: RunoutBeat) =>
      Array.from({ length: boards }, (_, b) =>
        b < beat.board ? length : b === beat.board ? beat.size : from,
      )

    clearTimers()
    setHeldTo(Array.from({ length: boards }, () => from))
    const complete = runoutDurationMs(beats)
    setArriving(true)
    setDuration(complete)
    beats.forEach((beat, i) => {
      timers.current.push(
        setTimeout(() => setHeldTo(i === beats.length - 1 ? null : at(beat)), beat.at),
      )
    })
    timers.current.push(setTimeout(() => setArriving(false), complete))
  }, [view])

  const holding = heldTo !== null
  const dealt = view?.boards?.length ? view.boards : view?.board ? [view.board] : []
  // Each board to its own street. The first board is the one the rest of the
  // table reads from — `board` is what everything outside this hook still
  // asks for — so it takes index 0's length.
  const held = (cards: string[], b: number) =>
    holding ? cards.slice(0, heldTo![b] ?? 0) : cards
  return {
    board: view ? held(view.board, 0) : [],
    boards: dealt.map(held),
    revealing: holding || arriving,
    // Not `revealing ? duration : 0` — see the field. Cleared where it becomes
    // untrue, which is the next hand, and nowhere else.
    boardCompleteMs: duration,
  }
}
