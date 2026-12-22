'use client'

import { Analytics } from '@vercel/analytics/next'

/**
 * Page views without the room they were of.
 *
 * Every event carries the address it happened on, and at a table that address
 * is the invitation. `docs/ux-validation-plan.md` says no event may include a
 * room code; the events themselves never did and the page views always have.
 */
export function redactRoom(url: string): string {
  return url.replace(/\/(room|join|history)\/[^/?#]+/g, '/$1/[id]')
}

export function PrivateAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: redactRoom(event.url) })} />
}
