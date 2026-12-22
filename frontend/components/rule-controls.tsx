'use client'

import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/**
 * The three shapes every setting in the rules sheet takes.
 *
 * Two or three choices that cover the nights people actually play, and a
 * fourth that opens a free number. The alternative — a bare input for every
 * setting — is what the create form used to be, and it asks somebody who wants
 * "the usual" to type six numbers to get it. The alternative in the other
 * direction, choices only, is the reason half of these settings were hard-coded
 * in the first place: the server accepts 0–600 seconds of time bank and the
 * form offered 60.
 */

function Label({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-sm font-semibold text-foreground">{label}</span>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </span>
  )
}

export function Segmented<T extends string | number>({
  label,
  hint,
  value,
  options,
  onChange,
  columns = 3,
}: {
  label: string
  hint?: string
  value: T
  options: { value: T; label: string; sub?: string }[]
  onChange: (next: T) => void
  columns?: 2 | 3 | 4
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label label={label} hint={hint} />
      <div
        role="group"
        aria-label={label}
        className={cn(
          'grid gap-2',
          columns === 2 && 'grid-cols-2',
          columns === 3 && 'grid-cols-3',
          columns === 4 && 'grid-cols-4',
        )}
      >
        {options.map((option) => (
          <Button
            key={String(option.value)}
            type="button"
            variant={option.value === value ? 'secondary' : 'outline'}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className="h-auto flex-col gap-0 whitespace-normal px-2 py-2 text-xs"
          >
            <span className="text-sm font-semibold">{option.label}</span>
            {option.sub ? (
              <span className="text-[10px] font-normal opacity-70">{option.sub}</span>
            ) : null}
          </Button>
        ))}
      </div>
    </div>
  )
}

/**
 * A number being typed, which is not always a number yet.
 *
 * Clearing the box to type 50 passes through nothing and through 5, and written
 * straight to the rules both of those were answers: nothing became 0 — which on
 * most of these means "off" — and 5 was one of the offered choices, so the box
 * closed under the thumb. What is on screen is what was typed; what is
 * committed is only ever a number the rule can hold.
 */
export function NumberDraft({
  id,
  value,
  onChange,
  min = 0,
  max = 1_000_000,
  label,
  autoFocus,
  className,
}: {
  id?: string
  value: number
  onChange: (next: number) => void
  min?: number
  max?: number
  label?: string
  autoFocus?: boolean
  className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <Input
      id={id}
      inputMode="numeric"
      autoFocus={autoFocus}
      className={className}
      value={draft ?? String(value)}
      aria-label={label}
      onChange={(event) => {
        const digits = event.target.value.replace(/[^0-9]/g, '')
        const typed = Number(digits)
        setDraft(typed > max ? String(max) : digits)
        if (digits && typed >= min) onChange(Math.min(max, typed))
      }}
      // Left half typed, the box goes back to the rule that is in force.
      onBlur={() => setDraft(null)}
    />
  )
}

/**
 * A number with a way out.
 *
 * "Other" is open because the value is not one of the choices — a table that
 * arrives holding 150 blinds opens on it with 150 in the box, without anybody
 * storing that it was custom — *or* because somebody asked for it. The second
 * half is a mode and has to be: read off the value alone, typing 20 on the way
 * to 200 closed the box, and tapping "Other" on a rule already at its ceiling
 * did nothing at all.
 */
export function NumberChoice({
  label,
  hint,
  value,
  choices,
  onChange,
  unit,
  translate,
  min = 0,
  max = 1_000_000,
}: {
  label: string
  hint?: string
  value: number
  choices: { value: number; label: string }[]
  onChange: (next: number) => void
  /** Shown after the free input, e.g. "blinds" or "min". */
  unit?: string
  /** What the free number comes to in the end, e.g. "· 1,500 chips". */
  translate?: (value: number) => string
  min?: number
  max?: number
}) {
  const id = useId()
  const [free, setFree] = useState(false)
  const isOther = free || !choices.some((choice) => choice.value === value)

  return (
    <div className="flex flex-col gap-1.5">
      <Label label={label} hint={hint} />
      <div role="group" aria-label={label} className="grid grid-cols-4 gap-2">
        {choices.map((choice) => (
          <Button
            key={choice.value}
            type="button"
            variant={!isOther && choice.value === value ? 'secondary' : 'outline'}
            aria-pressed={!isOther && choice.value === value}
            onClick={() => {
              setFree(false)
              onChange(choice.value)
            }}
            className="h-auto whitespace-normal px-1 py-2 text-xs"
          >
            {choice.label}
          </Button>
        ))}
        <Button
          type="button"
          variant={isOther ? 'secondary' : 'outline'}
          aria-pressed={isOther}
          aria-controls={id}
          // Opens on the rule in force, changing nothing: looking at the box is
          // not a decision about what goes in it.
          onClick={() => setFree(true)}
          className="h-auto whitespace-normal px-1 py-2 text-xs"
        >
          Other
        </Button>
      </div>
      {isOther ? (
        <div className="flex items-center gap-2">
          <NumberDraft
            id={id}
            autoFocus
            className="w-24"
            value={value}
            min={min}
            max={max}
            label={`${label}, exact value`}
            onChange={onChange}
          />
          <span className="text-xs text-muted-foreground">
            {unit}
            {translate ? ` ${translate(value)}` : ''}
          </span>
        </div>
      ) : null}
    </div>
  )
}

export function RuleSwitch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <Button
      type="button"
      variant={checked ? 'secondary' : 'outline'}
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className="h-auto min-h-11 justify-start whitespace-normal py-2 text-left"
    >
      <Label label={label} hint={hint} />
    </Button>
  )
}
