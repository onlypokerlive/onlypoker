"use client"

import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { HelpCircle, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Handed } from "@/lib/handedness"

/**
 * The cheat sheet, permanently one tap away.
 *
 * There is deliberately no onboarding: a tutorial in front of the first hand
 * is a tax on the nine times out of ten that nobody needs it. A question mark
 * that is always there costs nothing and is the thing people actually reach
 * for — mid-hand, when they have forgotten what the clock does.
 */
/** The entries the two switches belong to, named so they cannot drift. */
const PEEK_ENTRY = "Peek or tap to see your cards"
const SOUND_ENTRY = "Sound"

const ENTRIES: { title: string; body: string }[] = [
  {
    title: PEEK_ENTRY,
    body: "Press and hold for a private peek, then let go to hide your hand. A quick tap keeps the cards up briefly when you need a second look. The cards sit on the far side from your thumb, so it never covers them.",
  },
  {
    title: SOUND_ENTRY,
    body: "The speaker in the header cycles between the whole table, only your turn, and silence. Phones are usually on silent, so the table talks over the silent switch by default — which means it stops any music that was playing. Turn that off below and it mixes with the music instead, and goes quiet when your phone is on silent.",
  },
  {
    title: "Double-tap to check",
    body: "Anywhere on the felt, on your turn, when checking is free — the same knuckles on the table you would use in person. The buttons still work; this is just faster than finding one.",
  },
  {
    title: "Bet sizes",
    body: "The row above the buttons is the sizes you actually use. Preflop they are multiples of the big blind; after the flop they are fractions of the pot. Use + and − to nudge by half a big blind.",
  },
  {
    title: "The clock",
    body: "If the host put one on the table, running it out starts your personal time bank by itself, when the table has those too. Once that is spent the table checks for you if checking is free and folds otherwise. Miss three in a row and you are sat out until you come back.",
  },
  {
    title: "The pot",
    body: "The center total is everything in play, including the bets still in front of the players. The chips themselves move to the middle when the betting round ends. With somebody all in, each pot is counted apart.",
  },
  {
    title: "Stepping away",
    body: "You keep your seat and nobody waits for you — your hand is checked or folded the moment it comes round. The blinds still reach you, the same as at a real table, so a long break costs chips.",
  },
  {
    title: "After the hand",
    body: "Won without a showdown? You can turn over one card or both. Folded and still curious? Ask what would have come.",
  },
]

export function HelpSheet({
  handed,
  onHandedChange,
  overSilence,
  onOverSilenceChange,
}: {
  /** Which hand holds the phone, if the caller is keeping that setting. */
  handed?: Handed
  onHandedChange?: (next: Handed) => void
  /** Whether the table speaks over the phone's silent switch. */
  overSilence?: boolean
  onOverSilenceChange?: (next: boolean) => void
} = {}) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus()

    const onKey = (event: KeyboardEvent) => {
      // Reaching for the back gesture instead is how you leave the table by
      // accident, so Escape always closes the sheet first.
      if (event.key === "Escape") {
        event.preventDefault()
        setOpen(false)
        return
      }
      if (event.key !== "Tab") return

      const focusable = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      )
      if (focusable.length === 0) {
        event.preventDefault()
        panelRef.current?.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [open])

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        ref={triggerRef}
        onClick={() => setOpen(true)}
        aria-label="How to play"
        className="text-muted-foreground"
      >
        <HelpCircle />
      </Button>

      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="how-to-play-title"
            className="fixed inset-0 z-50 flex items-end justify-center bg-background/80 p-3 backdrop-blur-sm sm:items-center"
            onClick={() => setOpen(false)}
          >
            <div
              ref={panelRef}
              tabIndex={-1}
              // Stops a tap inside the sheet from closing it on the way out.
              onClick={(e) => e.stopPropagation()}
              className="room-panel flex max-h-[80svh] w-full max-w-md flex-col overflow-y-auto overscroll-contain rounded-2xl p-4 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between">
                <h2 id="how-to-play-title" className="font-serif text-lg font-bold text-card-foreground">
                  How to play
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  ref={closeRef}
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                >
                  <X />
                </Button>
              </div>
              <dl className="flex flex-col gap-3">
                {ENTRIES.map((e) => (
                  <div key={e.title}>
                    <dt className="text-sm font-semibold text-card-foreground">{e.title}</dt>
                    <dd className="text-sm text-muted-foreground">{e.body}</dd>
                    {/* The one setting on this screen, and it lives against
                        the sentence that explains the gesture it changes
                        rather than in a settings screen this app does not
                        have. Somebody who finds their own thumb in the way of
                        their own cards comes here to find out how the peek
                        works — which is exactly when to offer to move them. */}
                    {e.title === SOUND_ENTRY &&
                      overSilence !== undefined &&
                      onOverSilenceChange && (
                        <label className="mt-1.5 flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={overSilence}
                            onChange={(event) => onOverSilenceChange(event.target.checked)}
                            className="size-4 accent-[var(--primary)]"
                          />
                          <span className="text-xs text-muted-foreground">
                            Play even when my phone is on silent
                          </span>
                        </label>
                      )}
                    {e.title === PEEK_ENTRY && handed && onHandedChange && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">I hold my phone in my</span>
                        <div className="flex overflow-hidden rounded-lg border border-border/60">
                          {(["left", "right"] as const).map((hand) => (
                            <button
                              key={hand}
                              type="button"
                              aria-pressed={handed === hand}
                              onClick={() => onHandedChange(hand)}
                              className={cn(
                                "px-2.5 py-1 text-xs font-semibold capitalize transition-colors",
                                handed === hand
                                  ? "bg-primary text-primary-foreground"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {hand}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </dl>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
