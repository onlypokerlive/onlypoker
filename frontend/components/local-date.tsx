'use client'

import { useSyncExternalStore } from 'react'

const never = () => () => {}

/**
 * A moment, in the reader's own time.
 *
 * The page it sits on is rendered on a server that is somewhere else, and
 * formatted there a night that ended at a quarter to one was yesterday's. Empty
 * until the browser has it, because the browser is the only one that knows.
 */
export function LocalDate({ iso, withTime = false }: { iso: string; withTime?: boolean }) {
  const text = useSyncExternalStore(
    never,
    () => {
      const at = new Date(iso)
      if (Number.isNaN(at.getTime())) return ''
      return at.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
      })
    },
    () => '',
  )
  return <time dateTime={iso}>{text}</time>
}
