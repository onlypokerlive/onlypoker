import { expect, test, type Page } from '@playwright/test'

/**
 * The order an all-in is told in.
 *
 * Hands first, then the board, then the answer. It used to be the other way
 * round — the board was dealt out card by card over hole cards that stayed face
 * down until the river landed — and the reasoning behind that was sound: nothing
 * may name the hand before the board exists. Naming a hand and turning it over
 * are not the same act, and a board dealt out over cards nobody has seen is
 * three cards and no stakes. The tension of an all-in is entirely in knowing
 * what each player needs.
 *
 * Not a unit test, and it could not be: the two halves are timed by two
 * different hooks in two different components (`use-runout` and `use-showdown`),
 * and what this asserts is the *relation* between their clocks. jsdom will tell
 * you each of them is correct on its own, which is exactly what it did while
 * they disagreed.
 */

const PASSWORD = 'friends-only'

/** Both players all-in preflop, seen from the seat that shoved. */
async function allInPreflop(page: Page): Promise<void> {
  const api = page.request
  const host = await (
    await api.post('/api/rooms', {
      data: {
        name: 'Run-out test',
        hostName: 'Pablo',
        startingChips: 1000,
        smallBlind: 5,
        bigBlind: 10,
        password: PASSWORD,
        actionSeconds: 0,
      },
    })
  ).json()
  const guest = await (
    await api.post(`/api/rooms/${host.roomId}/join`, {
      data: { name: 'Sam', password: PASSWORD },
    })
  ).json()
  await api.post(`/api/rooms/${host.roomId}/start`, {
    data: { playerId: host.playerId, action: 'start' },
    headers: { 'x-player-token': host.token },
  })

  await page.addInitScript(
    ([id, value]) => localStorage.setItem(`holdem:session:${id}`, value),
    [
      host.roomId,
      JSON.stringify({
        roomId: host.roomId,
        playerId: guest.playerId,
        token: guest.token,
        isHost: false,
      }),
    ] as const,
  )
  await page.goto(`/room/${host.roomId}`)
  await expect(page.getByTestId('board')).toBeVisible()

  // Heads-up the small blind acts first, and that is the guest whose seat this
  // page is sitting in. Shove, then call — through the API, because how the
  // chips got in is not what this test is about and two browsers racing to a
  // preflop all-in is the flaky part.
  const act = async (
    who: { playerId: string; token: string },
    body: Record<string, unknown>,
  ) => {
    const state = await (
      await api.get(`/api/rooms/${host.roomId}/state?playerId=${who.playerId}`, {
        headers: { 'x-player-token': who.token },
      })
    ).json()
    const response = await api.post(`/api/rooms/${host.roomId}/action`, {
      data: { playerId: who.playerId, handNumber: state.room.handNumber, turnId: state.turnId, ...body },
      headers: { 'x-player-token': who.token },
    })
    expect(response.ok()).toBe(true)
  }
  await act(guest, { action: 'raise', amount: 1000 })
  await act(host, { action: 'call' })
}

/**
 * What is on the table right now.
 *
 * Four numbers and not one, because the failure this exists to catch is an
 * *order* between them. A first version counted face-up cards and stopped
 * there, and it passed while the ending it was supposedly guarding collapsed
 * into a single frame: the board was right, the hands were right, and
 * everything after the river happened at once.
 */
async function frame(page: Page) {
  return page.evaluate(() => {
    const outside = (selector: string) =>
      [...document.querySelectorAll(selector)].filter(
        // `[data-board]` and not the first board's test id: a hand run twice
        // puts a second row on the felt, and its five cards are not somebody's
        // hand.
        (el) => !el.closest('[data-board]') && !el.closest('[data-peek-band]'),
      )
    return {
      board: Number(
        document.querySelector('[data-testid="board"]')?.getAttribute('data-cards') ?? 0,
      ),
      // How the first card on it is printed: the rank against the card's width,
      // and the foot pip's line against its own size.
      print: (() => {
        const card = document.querySelector<HTMLElement>('[data-testid="board"] .card-face')
        const rank = card?.querySelector('b')
        const pip = card?.querySelector<HTMLElement>('.card-pip')
        if (!card || !rank || !pip) return null
        return {
          rank: parseFloat(getComputedStyle(rank).fontSize) / card.offsetWidth,
          pipLine: pip.offsetHeight / parseFloat(getComputedStyle(pip).fontSize),
        }
      })(),
      // Hands, not cards. Counted by the seat they are in, because a single
      // Hold'em hand is already two faces — so "two cards are up" and "both
      // players have shown" are the same number and different claims.
      //
      // Both seats in the ring, including your own: a hand the showdown turned
      // over is public, so your plate turns over with everybody else's, and
      // your zone at the bottom of the screen is excluded by `data-peek-band`
      // rather than by a filter here.
      //
      // Counted and not merely tested for presence, and that was the hole this
      // test had. It asked for *a* hand and got one — yours, which is the one
      // seat guaranteed to be in the reveal whatever the rule decides, since
      // the walk starts at the player who shoved. So it went on passing while
      // the hand across the table was thrown into the muck unseen and the
      // run-out played out over the winner's cards alone.
      handsUp: new Set(outside('.card-face').map((card) => card.closest('[data-piece="seat"]')))
        .size,
      // The winning five picking themselves out — the beat that answers the
      // hand, and the one that used to fire on the river.
      //
      // Counted across the whole table and not `outside` it: three of the five
      // are usually on the board and two are in a hand, and counting only the
      // hand half would be watching two of the five light and calling it the
      // sequence.
      lit: document.querySelectorAll('[data-lit="true"]').length,
      // Who the table has already written off. The server records the busts in
      // the same step that deals the rest of the board, so `out` is true from
      // the first frame of a run-out and the seat greyed itself out over an
      // empty board — the answer to the hand, in the plainest possible form,
      // a second and a half before the flop.
      knockedOut: document.querySelectorAll('[data-piece="seat"] .grayscale').length,
      // And what the felt is saying. During a run-out it narrates the action
      // that got everybody all in; the result belongs to the end.
      said: (document.querySelector('[aria-live="polite"] span')?.textContent ?? '').trim(),
      // And the money. It leaves only when the hand has finished being told.
      //
      // `pay-` and not any `[data-flight]`: chips fly three times in a hand —
      // a bet going forward, the street being raked in, and the pot going out —
      // and only the third is the answer. Asked without the prefix, the blinds
      // posting at the top of the hand count as the pot being paid.
      payingOut: [...document.querySelectorAll('[data-flight]')].some((el) =>
        el.getAttribute('data-flight')?.startsWith('pay-'),
      ),
    }
  })
}

test('an all-in shows the hands before it deals the board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await allInPreflop(page)

  // Sampled rather than waited on, because what is being checked is an order
  // and not a final state — and the final state of every one of these, right
  // and wrong, is identical: five cards, every hand face up, five cards lit and
  // the pot paid.
  type Frame = Awaited<ReturnType<typeof frame>> & { at: number }
  const shots: Frame[] = []
  const start = Date.now()
  while (Date.now() - start < 12_000) {
    shots.push({ at: Date.now() - start, ...(await frame(page)) })
    await page.waitForTimeout(50)
  }

  const dealt = shots.find((f) => f.board >= 5)
  expect(dealt, 'the board never finished').toBeTruthy()

  // *Both* hands are up while the board is still short. This is the whole
  // claim, and the count is the half of it that matters: an all-in is two
  // people needing different cards, so one hand face up over an empty board is
  // not a run-out being set up — it is the answer, printed early.
  //
  // Nobody mucks here. Neither player was ever allowed to fold, so neither has
  // a decision left to protect, and every card room in the world tables them
  // both (`_seats_that_cannot_muck`).
  const sweating = shots.filter((f) => f.handsUp === 2 && f.board < 5)
  expect(sweating.length, 'no frame had both hands up over an unfinished board').toBeGreaterThan(0)

  // And they were up before the first card of the run-out, not partway through
  // it: the flop lands on a table that already knows what it is looking at.
  const bothUp = shots.find((f) => f.handsUp === 2)!
  const firstCard = shots.find((f) => f.board > 0)!
  expect(bothUp.at).toBeLessThan(firstCard.at)

  // Printed to the size of the card and not to a size of its own. The table
  // sets one with the other, and for a while the glyphs ignored it: 8px ranks
  // on a 30px card, on the one row everybody at the table is reading.
  const print = shots.find((f) => f.print)?.print
  expect(print, 'no card on the board was ever measured').toBeTruthy()
  expect(print!.rank).toBeGreaterThan(0.38)
  // And the pip stands on the foot of the card, which it only does while its
  // line is exactly as tall as it is.
  expect(print!.pipLine).toBeCloseTo(1, 1)

  // Street by street, and unhurried. Each one on screen on its own, and long
  // enough to be a card rather than a flicker.
  //
  // Asserted as "these were seen, in this direction" rather than as the exact
  // list, because the list also contains the empty board — and whether this
  // loop got a sample in before the flop landed is a fact about how busy the
  // machine running it is, not about the table. The streets themselves cannot
  // be missed: they are more than a second apart, which is the actual claim.
  const sizes = [...new Set(shots.map((f) => f.board))]
  expect(sizes).toContain(3)
  expect(sizes).toContain(4)
  expect(sizes).toContain(5)
  // Forwards only: a board that went back is the next hand being dealt over it.
  expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
  const landed = (n: number) => shots.find((f) => f.board === n)!.at
  expect(landed(4) - landed(3)).toBeGreaterThan(600)
  expect(landed(5) - landed(4)).toBeGreaterThan(600)

  // Nothing gives the ending away while the board is still short. Both of
  // these arrive from the server in the response that ends the hand — the
  // busts are recorded and the winner is named in the same step that deals the
  // last three cards — so both used to be on screen before the flop was.
  const early = shots.filter((f) => f.board < 5)
  expect(
    early.filter((f) => f.knockedOut > 0).length,
    'a seat was greyed out before the board finished',
  ).toBe(0)
  expect(
    early.filter((f) => /won the pot|split the pot/.test(f.said)).length,
    'the winner was announced before the board finished',
  ).toBe(0)

  // And the river gets to land before it is read out. `card-arrive` takes
  // 420ms, and the felt used to start naming the winner the moment React put
  // the card in — over a card still turning edge-on.
  const said = shots.find((f) => /won the pot|split the pot/.test(f.said))
  if (said) expect(said.at - landed(5)).toBeGreaterThanOrEqual(300)

  // And then the answer, which is a separate act with a separate beat.
  //
  // This is the half the first version of this test did not look at, and it is
  // the half that was broken: the moment the river landed, the hook that timed
  // the run-out stopped saying how long it had taken, every beat still to come
  // fell into a past the clock had gone by, and the whole ending fired at once
  // — five cards lit in one frame with the pot leaving underneath them.
  const river = landed(5)
  const onTheRiver = shots.find((f) => f.at >= river)!
  expect(onTheRiver.lit, 'the winning five lit on the river itself').toBe(0)
  expect(onTheRiver.payingOut, 'the pot left with the river').toBe(false)

  // The five light one at a time rather than together.
  const litCounts = [...new Set(shots.filter((f) => f.at >= river).map((f) => f.lit))]
  expect(litCounts.length, 'the lighting happened in a single frame').toBeGreaterThan(2)

  // And the money is last. `payingOut` catches the chips mid-flight, so a run
  // that samples either side of it still sees the order it happened in.
  const firstLit = shots.find((f) => f.lit > 0)!
  const paid = shots.find((f) => f.payingOut)
  if (paid) expect(paid.at).toBeGreaterThanOrEqual(firstLit.at)
})
