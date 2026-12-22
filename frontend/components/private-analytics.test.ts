import { describe, expect, it } from 'vitest'

import { redactRoom } from '@/components/private-analytics'

describe('page views', () => {
  it('never carry the room they were of', () => {
    for (const page of ['room', 'join', 'history']) {
      expect(redactRoom(`https://x.test/${page}/ABC123?a=1`)).toBe(`https://x.test/${page}/[id]?a=1`)
    }
  })

  it('leave everything else alone', () => {
    expect(redactRoom('https://x.test/history')).toBe('https://x.test/history')
  })
})
